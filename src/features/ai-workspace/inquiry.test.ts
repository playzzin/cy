import {inquiryRequest,Inquiry,monthFor} from './inquiry';
import {conversationTask} from './agentPlan';
const last=(kind:Inquiry['kind'])=>({id:'previous',month:monthFor(-1),kind,sheet:{rows:[],columns:[],note:'',title:''}});
test('직접 조회는 원본이 다른 표로 넘기지 않고 월을 먼저 확인한다',()=>{
  for(const [kind,q,follow,part] of [
    ['workerDays','이 작업자 월별 공수와 중복 일자를 비교해줘','그중 날짜가 겹치는 것만 보여줘','duplicates'],
    ['internalMatch','내부지원 간 곳의 공수와 상대팀 공수를 대조해줘','차이 나는 날짜만 남겨줘','differences'],
    ['savedList','지난달에 저장한 분석 조건을 찾아줘','그중 마지막에 저장한 조건을 보여줘','latest'],
    ['weekUsage','최근 일주일 Gemini 사용량과 실패 유형을 보여줘','실패한 요청만 유형별로 모아줘','failures'],
    ['roleMenu','팀장과 매니저 메뉴 차이를 보여줘','팀장만 볼 수 있는 것만 남겨줘','leaderOnly']
  ] as const){
    expect(conversationTask(q)).toBe('inquiry');
    expect(inquiryRequest(q)).toMatchObject({kind});
    expect(inquiryRequest(follow,last(kind))).toEqual({kind,previous:'previous',part});
  }
  expect(inquiryRequest('지난 보고서와 같은 양식으로 이번 달 보고서 만들어줘')).toMatchObject({kind:'savedMonth',month:monthFor(0)});
  expect(inquiryRequest('외부지원 간 곳과 온 곳을 팀별로 분리해줘')).toEqual({kind:'externalSides',askMonth:true});
  expect(inquiryRequest('지난달',undefined,{kind:'externalSides',askMonth:true})).toEqual({kind:'externalSides',month:monthFor(-1)});
  const pending=inquiryRequest('1팀만 외부지원 간 곳과 온 곳을 팀별로 분리해줘');
  if(!pending||!('askMonth' in pending))throw Error('월 확인 누락');
  expect(inquiryRequest('지난달',undefined,pending)).toMatchObject({kind:'externalSides',month:monthFor(-1),pick:'1팀'});
  expect(inquiryRequest('지난달 A현장에서 외부지원 간 곳과 온 곳을 팀별로 분리해줘')).toHaveProperty('error');
  expect(inquiryRequest('최근 일주일 Gemini 가상철수 사용량과 실패 유형을 보여줘')).toHaveProperty('error');
  expect(inquiryRequest('그중 1팀만 양쪽을 보여줘',last('externalSides'))).toEqual({kind:'externalSides',previous:'previous',pick:'1팀',part:''});
  for(const q of ['그중 가상철수의 실패만 보여줘','그중 1팀의 실패만 보여줘','그중 어제 실패한 요청만 보여줘'])
    expect(inquiryRequest(q,last('weekUsage'))).toHaveProperty('error');
  expect(inquiryRequest('간 곳만',last('externalSides'))).toEqual({kind:'externalSides',previous:'previous',part:'outgoing'});
  expect(inquiryRequest('온 곳만',last('externalSides'))).toEqual({kind:'externalSides',previous:'previous',part:'incoming'});
  expect(inquiryRequest('그중 1팀 간 곳만 보여줘',last('externalSides'))).toMatchObject({pick:'1팀',part:'outgoing'});
  expect(inquiryRequest('그중 1팀이 받은 것만 보여줘',last('externalSides'))).toMatchObject({pick:'1팀',part:'incoming'});
  expect(inquiryRequest('그중 1팀의 어제 내역만 보여줘',last('externalSides'))).toHaveProperty('error');
  for(const [kind,text] of [
    ['workerDays','그중 1팀의 중복만 보여줘'],['workerDays','그중 11일 중복만 보여줘'],
    ['savedList','그중 1팀의 마지막 조건을 보여줘'],['internalMatch','그중 1팀만 차이 나는 날짜를 보여줘'],
    ['roleMenu','그중 총무도 볼 수 있는 메뉴'],['weekUsage','그중 12월 실패만 보여줘']
  ] as const)expect(inquiryRequest(text,last(kind))).toHaveProperty('error');
  expect(inquiryRequest('그중 1팀은 빼줘',last('externalSides'))).toHaveProperty('error');
  expect(inquiryRequest('가상철수 최근 일주일 Gemini 사용량')).toHaveProperty('error');
  expect(inquiryRequest('지난달 외부지원간 노무내역서를 엑셀로 저장해 줘')).toBeUndefined();
});
test.each(['지난달 8일 내부지원 간 곳의 공수와 상대팀 공수를 대조해줘',...['30만원 이상만','김민수만','대구만'].map(what=>'지난달 외부지원 간 곳과 온 곳을 팀별로 '+what+' 분리해줘')])('미지원 조건을 지운 채 월 전체를 조회하지 않는다 %s',value=>{
  expect(inquiryRequest(value)).toHaveProperty('error');
});

test.each([
  ['지난달 외부지원 간 곳과 온 곳 중 간 곳만 팀별로 분리해줘','outgoing'],
  ['지난달 외부지원 간 곳과 온 곳 중 받은 곳만 팀별로 분리해 주세요','incoming'],
  ['팀장과 매니저 메뉴 차이 중 팀장만 보여 주세요','leaderOnly'],
  ['지난달 내부지원 간 곳의 공수와 상대팀 공수 차이만 보여 주세요','differences']
])('첫 질문의 한정 조건도 실행 명령에 담는다 %s',(q,part)=>{
  expect(inquiryRequest(q)).toMatchObject({part});
});
test('월을 나중에 물어도 방향은 유지하고 모순되는 조건은 묻는다',()=>{
  const waiting=inquiryRequest('1팀만 외부지원 간 곳과 온 곳 중 간 곳만 팀별로 분리해줘');
  if(!waiting||!('askMonth' in waiting))throw Error('월 선택 누락');
  expect(inquiryRequest('지난달',undefined,waiting)).toMatchObject({pick:'1팀',part:'outgoing'});
  expect(inquiryRequest('지난달 외부지원 간 곳만 온 곳만 팀별로 분리해줘')).toHaveProperty('error');
});
