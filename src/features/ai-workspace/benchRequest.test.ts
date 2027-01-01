import {benchRequest} from './benchRequest';
import {conversationTask} from './agentPlan';

const cases=[["S025","이 현장과 비슷한 이름의 기존 현장 찾아줘","같은 회사 후보로 좁혀줘"],["S026","명함과 사업자 자료에서 거래처 등록안 만들어줘","두 자료가 다른 값만 알려줘"],["S027","중복 아닌 현장만 선택한 회사 아래 등록해줘","선택한 회사에 체크한 현장만 반영해줘"],["S021","우리 팀 작업자 중 서류가 빠진 사람 알려줘","그중 한 종류만 빠진 사람을 보여줘"],["S022","신분증과 통장을 나눠서 한 사람씩 대조해줘","서로 맞지 않는 건만 보여줘"],["S023","동명이인 확인 후 신규 작업자 접수해줘","두 번째 후보로 접수 내용을 다시 보여줘"]];
test.each(cases)('%s retains its source and job for the follow-up',(job,q,follow)=>{
  expect(conversationTask(q)).toBe('bench');
  expect(benchRequest(q)).toEqual({job});
  expect(benchRequest(follow,{id:'ticket',job})).toEqual({job,previous:'ticket',refine:true});
  expect(benchRequest('승인해줘',{id:'ticket',job})).toBeUndefined();
});
test('서류 누락은 소속 외의 팀, 제외, 전체를 대체 조회하지 않는다',()=>{
  for(const q of ['2팀 작업자 중 서류가 빠진 사람 알려줘','1팀 제외하고 서류 누락된 작업자 알려줘','모든 팀 작업자 서류 누락을 찾아줘'])
    expect(benchRequest(q)?.job).toBe('hold');
});
