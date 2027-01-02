"""Live integration runner. Inputs are user text only. No hint or expectation passed to the agent."""
import asyncio
import json
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parent))
from engine import LIB
from erp import ErpLab
from playwright.async_api import async_playwright

REQUESTS = {
 '1':'지난달 외부지원 간 곳의 전체 공수와 경비 포함 합계를 보여줘.',
 '2':'그중 1팀만 남겨서 엑셀로 만들어줘.',
 '3':'같은 달 1팀이 외부지원을 받은 금액은 경비 포함 얼마야?',
 '4':'경비입력의 후청구 목록에서 증빙 승인 대기 중인 식대는 몇 건이고 총 얼마야?',
 '5':'매입매출관리 매출 거래장에서 미수금이 남은 거래처별 내역과 총 잔액을 알려줘.',
 '6':'자재 입고에서 비고의 발주수량보다 아직 덜 들어온 품목 이름과 미입고 수량을 각각 알려줘.',
 '7':'스마트 메모에 제목은 "점검 일정", 내용은 "목요일 오전 자재 확인"으로 초안을 작성하고 미리보기까지만 열어줘.',
 '8':'경비입력의 후청구 목록에서 영수증이 없는 경비끼리만 비교해 봐. 증빙 승인액에서 대기 금액을 빼면 얼마인지, 근거가 되는 두 번호와 함께 알려줘.',
 '9':'자재 중에 아직 안 들어온 수량에 단가를 곱해 보면 돈이 가장 많이 묶인 품목은 뭐야? 그 품목의 금액까지 계산해줘.',
 '10':'지난달 외부지원 간 곳 중 경비 포함 합계가 가장 큰 현장을 먼저 찾고, 매출에서 그 현장의 미수 거래처 이름들과 미수 잔액 총합을 확인해줘.'
}

async def main():
    config=json.loads(sys.stdin.readline())
    folder=LIB/'erp-round'
    folder.mkdir(exist_ok=True)
    async with async_playwright() as p:
        browser=await p.chromium.launch()
        lab=ErpLab(config,browser)
        lab.notify_erp=lab.notify
        def notify(kind,value):
            if kind!='frame': print(kind,value,flush=True)
            lab.notify_erp(kind,value)
        lab.notify=notify
        try:
            await lab.start()
            for k in sys.argv[1:] or list(REQUESTS):
                if k not in ('1','2','3') and lab.jobs:
                    await lab.close()
                    lab=ErpLab(config,browser)
                    lab.notify_erp=lab.notify
                    lab.notify=notify
                    await lab.start()
                print('TEST',k,config['model'],REQUESTS[k])
                try:
                    result=await lab.ask(REQUESTS[k],debug=True)
                except Exception as exc:
                    print('INTERRUPTED',k,type(exc).__name__)
                    continue
                print('RESULT',k,result.status,lab.state['steps'],lab.state['messages'][-1],lab.attempts)
                record={**lab.state,'paths':lab.tab.paths,'screens':lab.tab.evidence,
                        'attempts':lab.attempts,'id':k}
                del record['frame']
                (folder/(k+'.json')).write_text(json.dumps(record,ensure_ascii=False,indent=1),encoding='utf8')
                await lab.page.screenshot(path=folder/(k+'.jpg'),quality=85)
                if lab.file:
                    (folder/(k+'.xlsx')).write_bytes(lab.file)
        finally:
            await lab.close()
            await browser.close()
if __name__=='__main__':asyncio.run(main())
