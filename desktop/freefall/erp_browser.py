"""End-to-end check via the same chat box and buttons that a user sees."""
import asyncio
import json
import sys
import time
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from erp_test import REQUESTS, LIB

# Additional question written after the runtime was frozen, not loaded in the ERP server.
EXTRA = {
    '11': '매입매출관리에서 이번 달 매출 전표별로 매출액에서 입금액을 뺐을 때 차이가 가장 큰 전표와 현장을 찾아. 그 현장에 대해 이번 달 경비입력의 후청구 목록에서 식대 합계와 그중 증빙 승인된 금액을 알려줘.'
}
from playwright.async_api import async_playwright

async def check():
    out=LIB/'erp-browser'
    out.mkdir(exist_ok=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch()
        page=None
        for k in sys.argv[1:] or list(REQUESTS):
            question=(EXTRA if k in EXTRA else REQUESTS)[k]
            if not page or k not in ('2','3'):
                if page:
                    await page.close()
                mobile=k in ('6','7','8')
                w,h=(384,716) if mobile else (1440,900)
                page=await browser.new_page(viewport=dict(width=w,height=h),
                         has_touch=mobile,is_mobile=mobile,locale='ko-KR')
                await page.goto('http://127.0.0.2:3000/reports/ai-workspace')
                await page.wait_for_selector('#frame:not([hidden])',timeout=38000)
                assert await page.evaluate('document.documentElement.scrollWidth <= innerWidth')
                await page.screenshot(path=out/f'start-{w}.png',full_page=True)
                await page.click('#expand')
                await page.wait_for_selector('dialog[open]')
                await page.click('#close')
            print('QUESTION',k,question)
            start=time.monotonic()
            await page.fill('textarea',question)
            n=await page.locator('.assistant').count()
            if mobile:
                await page.tap('#submit')
            else:
                await page.press('textarea','Enter')
            await page.locator('.assistant').nth(n).wait_for(timeout=380000)
            await page.wait_for_timeout(300)
            record={'number':k,'model':await page.locator('#model').inner_text(),'width':w,
                    'question':question,'status':await page.locator('#status').inner_text(),
                    'answer':await page.locator('.assistant').last.inner_text(),
                    'steps':await page.locator('#steps li').all_inner_texts(),
                    'result':await page.locator('#result').inner_text(),
                    'time':round(time.monotonic()-start,1)}
            print('ANSWER',k,record['status'],record['answer'],record['steps'])
            await page.screenshot(path=out/(k+'.png'),full_page=True)
            if k=='2' and await page.get_by_role('button',name='엑셀 내려받기').count():
                async with page.expect_download() as event:
                    await page.get_by_role('button',name='엑셀 내려받기').click()
                await (await event.value).save_as(out/'2.xlsx')
            if k=='7' and await page.get_by_role('button',name='이 대화에만 저장').count():
                await page.tap('#result button')
                await page.wait_for_selector('#memos summary')
                await page.tap('#memos summary')
                record['local']=await page.locator('#memos').inner_text()
                assert await page.locator('#result button').count()==0
            (out/(k+'.json')).write_text(json.dumps(record,ensure_ascii=False,indent=1),encoding='utf8')
            if k in ('3','7'):
                await page.fill('textarea','현재 현장별 자료 확인')
                await page.click('#submit')
                await page.click('#stop',timeout=5200)
                await page.locator('#status').filter(has_text="중단됨").wait_for(timeout=10000)
                print('STOP OK',w)
        if page:
            await page.close()
        await browser.close()
if __name__=='__main__':
    asyncio.run(check())
