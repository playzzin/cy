"""Out-of-sample test inputs. No import from server, fixture, browser or Freefall planner."""
from pathlib import Path
import sys, asyncio
sys.path.insert(0,str(Path(__file__).resolve().parent))
from trial import run

def changed(books):
    # Change the data only, after the frozen app has been loaded. No prompt changes.
    def row(book, record):
        return next(r for r in books[book]['rows'] if r['번호']==record)
    row(1,'E5')['금액']=56000
    row(3,'M1').update(입고=10, 미입고=20)
    row(0,'R3').update(공수=4, 노무비=920000, 합계=935000)
    row(2,'B2').update(입금액=725000, 잔액=25000, 상태='미수')

if __name__=='__main__':
    asyncio.run(run([
        ['영수증이 없는 경비끼리만 비교해 봐. 승인액에서 대기 금액을 빼면 얼마인지, 근거가 되는 두 번호와 함께 알려줘.'],
        ['자재 중에 아직 안 들어온 수량에 단가를 곱해 보면 돈이 가장 많이 묶인 품목은 뭐야? 그 품목의 금액까지 계산해줘.'],
        ['지난달 외부지원 간 곳 중 경비 포함 합계가 가장 큰 현장을 먼저 찾고, 매출에서 그 현장의 미수 거래처 이름들과 미수 잔액 총합을 확인해줘.']
    ],sys.argv[1],8,changed if '--changed' in sys.argv else None))
