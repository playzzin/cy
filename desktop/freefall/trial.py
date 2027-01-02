"""Manual acceptance prompts, kept entirely outside the agent."""
from pathlib import Path
import sys,asyncio,json,time,re
sys.path.insert(0,str(Path(__file__).resolve().parent))
from lab import Lab
from engine import ROOT
from playwright.async_api import async_playwright

BASE=[
    ['지난달 외부지원 간 곳의 전체 공수와 경비 포함 합계를 보여줘.',
     '그중 1팀만 남겨서 엑셀로 만들어줘.',
     '같은 달 1팀이 외부지원을 받은 금액은 경비 포함 얼마야?'],
    ['경비대장에 승인 대기 중인 식대는 몇 건이고 총 얼마야?'],
    ['미수금이 남은 거래처 내역만 열고 총 잔액을 알려줘.'],
    ['자재 입고에서 아직 덜 들어온 품목 이름과 미입고 수량을 각각 알려줘.'],
    ['스마트 메모에 제목은 "점검 일정", 내용은 "목요일 오전 자재 확인"으로 초안을 작성하고 미리보기까지만 열어줘.']
]
async def run(prompts,folder,start=1,variation=None):
    config=json.loads(sys.stdin.readline())
    if variation:
        variation(config['data']['books'])
    if not re.fullmatch(r'ff-[a-z0-9-]+',folder):
        raise ValueError('Use a local ff- report directory')
    report=ROOT/'.firebase'/folder
    report.mkdir(exist_ok=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch(headless=True)
        n=start
        for group in prompts:
            lab=Lab(config,browser)
            await lab.start()
            for question in group:
                print(n,question,flush=True)
                t=time.monotonic()
                try:
                    result=await lab.ask(question,True)
                    s=lab.state
                    item=dict(prompt=question,model=config['model'],status=result.status,
                              turns=result.turns,steps=s['steps'],answer=result.summary,
                              checks=lab.attempts,score=result.verified_p,claim=result.claim,
                              elapsed=round(time.monotonic()-t,1),screen=lab.last)
                    if lab.file:
                        (report/f'{n}.xlsx').write_bytes(lab.file)
                    if 'draft' in s:
                        ticket=s['draft']['key']
                        assert not lab.saved
                        item['receipt']=lab.approve(ticket)
                        assert lab.saved[ticket]==item['receipt']
                        try:
                            lab.approve(ticket)
                        except ValueError:
                            item['repeatRejected']=True
                        assert item['repeatRejected'] and len(lab.saved)==1
                    await lab.page.screenshot(path=report/f'{n}.png')
                    (report/f'{n}.json').write_text(json.dumps(item,ensure_ascii=False,indent=2),encoding='utf8')
                    print('RESULT',n,item['status'],s['steps'],item['answer'],flush=True)
                except Exception:
                    # A failed rerun must not pass verification using a previous result.
                    (report/f'{n}.json').write_text('{"status":"error"}',encoding='utf8')
                    raise
                n+=1
            await lab.close()
        await browser.close()
if __name__=='__main__':
    asyncio.run(run(BASE,sys.argv[1]))
