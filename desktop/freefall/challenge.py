"""Blind follow-up test written only after rechecking the original ten requests."""
from pathlib import Path
import sys
import asyncio

sys.path.insert(0,str(Path(__file__).resolve().parent))
from trial import run

if __name__=='__main__':
    asyncio.run(run([
        ['경비대장에서 대기 중인 금액이 제일 큰 건의 번호와 팀을 찾고, '
         '지난달 그 팀이 외부로 지원 나간 공수에서 외부 지원을 받은 공수를 빼면 얼마인지 알려줘.'],
        ['1팀의 작업자별 남은 연차 휴가 일수를 확인해줘.']
    ], 'ff-challenge', 11))
