import {benchRequest} from './benchRequest';
import {conversationTask} from './agentPlan';

const cases=[["S013","내일 현장별 부족 인원을 계산해줘","인원이 모자란 현장만 보여줘"],["S017","전국 지원 요청 중 날짜와 지역이 맞는 팀 찾아줘","같은 날짜에 이 지역만 찾아줘"],["S014","지원팀을 두 현장에 나눠서 배정하는 안을 만들어줘","A현장에 한 명 더 배정하면 어떻게 돼?"],["S019","선택한 현장 모집공고와 지원 요청서를 써줘","인원만 바꿔 두 문서를 다시 써줘"],["S018","협력팀별 요청 인원과 실제 출역을 대조해줘","미달한 팀만 알려줘"],["S016","다음 주 금요일 휴무를 신청해줘","신청할 날짜와 겹치는 일정을 먼저 보여줘"],["S028","마감할 현장에 남은 일보와 청구가 있는지 확인해줘","미결 청구만 따로 보여줘"],["S025","이 현장과 비슷한 이름의 기존 현장 찾아줘","같은 회사 후보로 좁혀줘"],["S026","명함과 사업자 자료에서 거래처 등록안 만들어줘","두 자료가 다른 값만 알려줘"],["S027","중복 아닌 현장만 선택한 회사 아래 등록해줘","선택한 회사에 체크한 현장만 반영해줘"],["S021","우리 팀 작업자 중 서류가 빠진 사람 알려줘","그중 한 종류만 빠진 사람을 보여줘"],["S022","신분증과 통장을 나눠서 한 사람씩 대조해줘","서로 맞지 않는 건만 보여줘"],["S023","동명이인 확인 후 신규 작업자 접수해줘","두 번째 후보로 접수 내용을 다시 보여줘"]];
test.each(cases)('%s retains its source and job for the follow-up',(job,q,follow)=>{
  expect(conversationTask(q)).toBe('bench');
  expect(benchRequest(q)).toEqual({job});
  expect(benchRequest(follow,{id:'ticket',job})).toEqual({job,previous:'ticket',refine:true});
  expect(benchRequest('승인해줘',{id:'ticket',job})).toBeUndefined();
});
test('서류 누락은 소속 외의 팀, 제외, 전체를 대체 조회하지 않는다',()=>{
  for(const q of ['우리 팀 작업자 중 통장 서류가 빠진 사람 알려줘','우리 팀 작업자 중 위임장 서류가 빠진 사람 알려줘','우리 팀 작업자 중 가상두리의 서류 누락만 확인해줘','2팀 작업자 중 서류가 빠진 사람 알려줘','1팀 제외하고 서류 누락된 작업자 알려줘','모든 팀 작업자 서류 누락을 찾아줘'])
    expect(benchRequest(q)?.job).toBe('hold');
});
