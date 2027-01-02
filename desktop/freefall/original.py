"""Additional, read-only integration check. Requires the audited synthetic team fixture on :3018."""
import asyncio
import hashlib
import json
from pathlib import Path
import sys
import urllib.parse

sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import Tab, ROOT, OBSERVE, ExecResult
from playwright.async_api import async_playwright

ORIGIN='http://127.0.0.1:3018'
TEAM=ORIGIN+'/manpower/team-management'
# Refuse to send a frame if the audited synthetic test data or visible copy changes.
TABLE='d247507af39f050c17e8e62f9c818e5a2233677d64330a2416dfb828f365a93b'
TWO='cb19199d0fe379ab13ca6538966d6cd9a7d4b25c1faba8337535bf6108a898d3'
BUTTONS={'표 보기','두 줄 보기'}

async def verify(page):
    if page.url!=TEAM:
        raise RuntimeError('Local lab required')
    text=' '.join((await page.inner_text('body')).split())
    mode=hashlib.sha256(text.encode()).hexdigest()
    if mode not in {TABLE,TWO} or await page.evaluate(
            """()=>[...document.querySelectorAll('input,textarea')].some(e=>e.type!=='checkbox'&&!!e.value)"""):
        raise RuntimeError('Only the verified synthetic team fixture is allowed')
    return mode

class OnlyDisplay:
    def __init__(self,page):
        self.page=page
        self.viewport_size=page.viewport_size

    async def screenshot(self,**opts):
        await verify(self.page)
        shot=await self.page.screenshot(**opts)
        await verify(self.page)
        return shot

    async def evaluate(self,request):
        if request!=OBSERVE:
            raise ValueError('Unexpected observation')
        await verify(self.page)
        return [x for x in await self.page.evaluate(request) if x['role']=='AXButton' and x['title'] in BUTTONS]

    def locator(self,selector):
        return self.page.locator(selector)

class ReadOnly(Tab):
    async def remember_view(self):
        # Require the model to read this ERP view from rendered pixels.
        return

    async def execute(self,cmd,frame):
        if cmd.verb not in ('wait','el_press') or (
                cmd.verb=='el_press' and cmd.args['element'].get('title') not in BUTTONS):
            return ExecResult(cmd,error='Only the two view controls are available')
        return await super().execute(cmd,frame)

async def local(r):
    u=urllib.parse.urlparse(r.request.url)
    if u.scheme=='http' and u.hostname in ('127.0.0.1','localhost') and u.port in (3018,9099,8080,5001,9199):
        return await r.continue_()
    return await r.abort()

async def check():
    config=json.loads(sys.stdin.readline())
    async with async_playwright() as p:
        b=await p.chromium.launch()
        ctx=await b.new_context(viewport={'width':1440,'height':880},service_workers='block')
        await ctx.route('**/*',local)
        page=await ctx.new_page()
        await page.goto(ORIGIN+'/reports/ai-workspace?agentDemo=dev&hub=agent&flow=2')
        link=page.locator('a[href="http://127.0.0.2:3000/reports/ai-workspace"]')
        await link.wait_for(timeout=18000)
        assert await link.get_attribute('referrerpolicy')=='no-referrer'
        await page.goto(TEAM+'?agentDemo=dev')
        await page.get_by_text('가상 지원팀 QA',exact=True).first.wait_for(timeout=20000)
        assert '검증 서버' in await page.inner_text('body')
        await page.get_by_role('button',name='표 보기',exact=True).click()
        await page.wait_for_timeout(900)
        assert await verify(page)==TABLE
        await ctx.set_offline(True)
        tab=ReadOnly(OnlyDisplay(page),lambda *_:None)
        question='두 줄 보기로 바꿔서 1팀과 2팀의 누적공수를 각각 확인하고 어느 팀이 몇 공수 더 많은지 알려줘.'
        reply=await tab.run(config,question)
        result={'status':reply.status,'actions':tab.actions,'summary':reply.summary}
        print(json.dumps(result,ensure_ascii=False))
        assert reply.status=='done' and await verify(page)==TWO and tab.actions==['두 줄 보기']
        assert all(x in reply.summary for x in ['2팀','17','1팀','9.5','7.5'])
        await page.screenshot(path=ROOT/'.firebase/ff-ui/erp-teams.png')
        await b.close()

if __name__=='__main__':
    asyncio.run(check())
