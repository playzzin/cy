import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import * as admin from 'firebase-admin';
import type {Input} from './chatPlan';

if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-plan-unit'});
const {askGemini,checkProposal,checkQuestion,requestBody,stopBeforeModel}:typeof import('./chatPlan')=require('./chatPlan');

const input:Input={
  ids:['A03','A04','A10','A31','A44'],anchor:'2027-01',canExport:true,
  question:'전달에 외부지원간 노무내역서를 엑셀로 저장해줘'
};
const base={task:'A44',steps:['read','group','sum','show'],month:'2026-12',area:'external',
  flow:'out',team:'',sites:[],follow:false,missing:''};
const excel={...base,steps:[...base.steps,'excel']};
const next={...base,follow:true,month:'',flow:'',area:''};
test('개인 업무는 본인 현황 조회만 계획하며 다른 업무나 수정으로 바꾸지 않는다',()=>{
  const req:Input={...input,ids:['A45','A46'],question:'내 할 일 기한 확인'};
  const choice={...next,task:'A45',follow:false,steps:['read','show']};
  assert.equal(checkProposal(req,choice).status,'ready');
  assert.equal(checkProposal({...req,question:'내가 요청한 할 일 중 기한이 지난 건과 오늘 마감 건수를 확인해줘'},choice).status,'ready');
  assert.equal(checkProposal({...req,question:'내 할 일 완료 처리'},choice).status,'blocked');
  assert.equal(checkProposal({...req,question:'내 스마트 메모 체크리스트 확인'},{...choice,task:'A46'}).status,'ready');
  assert.notEqual(checkProposal({...req,question:'내 할 일 중 지난달만'},choice).status,'ready');
  assert.notEqual(checkProposal(req,{...choice,task:'A46'}).status,'ready');
  assert.throws(()=>checkProposal({...req,ids:['A46']},choice));
});
test('출처 문의를 재실행으로, 신분증 대조를 신규 등록으로 확대하지 않는다',()=>{
  const req:Input={...input,ids:['A08','A11','A12'],question:'이 결과가 어느 원장에서 왔는지 보여줘'};
  const choice={...next,follow:false,task:'A08',steps:['read','show']};
  assert.equal(checkProposal(req,choice).status,'clarify');
  const identity={...req,question:'신분증과 통장을 나눠서 한 사람씩 대조해줘'};
  const read={...choice,task:'A11',steps:['attach','read','compare','review']};
  assert.equal(checkProposal(identity,read).status,'review');
  assert.equal(checkProposal(identity,{...read,task:'A12'}).status,'clarify');
});
const first=()=>checkProposal(input,excel);
const scoped=(question:string)=>({...input,question,previous:first().memory});
const plain={...input,question:'지난달 외부지원 간 곳 조회'};
const blank={...next,follow:false};
test('조회 도구가 지원하는 사람·직책·기간·팀 범위와 일치할 때만 진행한다',()=>{
  for(const [task,good,bad] of [
    ['A03',['지난달 1팀 전체 공수 보여줘','지난달 A현장의 공수','지난달 1팀의 총공수','팀별 공수와 작업자 수를 알려줘','어제 공수 알려줘','어제 1팀 공수 알려줘','현장별 실제 공수','지난달 1팀에 몇 명이 출역했어?','이번 달 현장별로 몇 명이 일했는지 보여줘'],
      ['작업자 한 명의 지난달 공수만 보여줘','한 사람의 공수만 알려줘','개인 한 명의 공수를 알려줘','가상철수 한 명의 공수만 확인해 줘','두 명의 공수만 엑셀로','작업자별 공수 PDF로',
       '지난달 공수 중 가상철수만 보여줘','지난달 공수 가상철수만','지난달 공수 김민수','지난달 가상철수 공수 확인해줘','가상민호 공수만 보여줘','지난달 가상철수의 공수만 보여줘','가상영희의 전월 출역 내역','지난달 내 공수만 알려줘','가상철수 씨의 지난달 공수 보여줘','내가 일한 지난달 공수 보여줘','지난달 개인 공수 보여줘']],
    ['A02',['내 메뉴 보여줘'],['매니저와 사무직이 볼 수 있는 메뉴가 어떻게 달라?','직책 간 메뉴 권한을 비교해줘',
       '팀장과 반장의 권한이 어떻게 달라?','팀장과 사원 메뉴 목록을 대조해줘','사무직의 메뉴만 알려줘']],
    ['A01',['작업자 등록 메뉴 찾아줘','팀장 메뉴 찾아줘'],['팀장과 사무직의 메뉴 목록을 보여줘']],
    ['A31',['이번 달 내 Gemini 사용량을 보여줘','내 호출 수를 알려줘','내 계정의 이번 달 Gemini 호출 수'],
      ['Gemini 사용량은 가상철수만 보여줘','Gemini 사용량 가상철수','Gemini 가상철수 호출 수','가상철수 Gemini 호출 수 알려줘','가상철수 이번 달 Gemini 사용량','모든 계정의 Gemini 호출 수','가상철수의 사용량 보여줘','다른 계정의 비용','내 주간 사용량을 보여줘','한 주 동안 내 Gemini 호출 수 알려줘','내 주별 사용량','전 주 비용','2주간 사용료','우리 회사 전체 사용량','다른 사용자의 호출 수',
       '우리 회사 Gemini 호출 수 보여줘','1팀의 Gemini 사용량 알려줘','내 하루치 사용량을 보여줘','이번 달 대표이사 Gemini 사용량']],
    ['A07',['지난달 1팀 정산 근거 비교해줘','지난달 1팀 전체 정산 근거 확인','지난달 전체 팀 정산 근거를 확인해줘'],
      ['전체 팀과 사무소의 정산액을 비교해줘','1팀과 전체 팀 정산 근거','1팀과 3팀 정산 비교','1,3팀 정산 비교','두 팀 정산 근거 엑셀로','팀마다 정산 보고서']]
  ] as const){
    const check=(question:string)=>checkProposal({...input,ids:[task],question},{...blank,task,steps:['read','show']});
    for(const q of good)assert.equal(check(q).status,'ready',q);
    for(const q of bad){
      const decision=check(q);
      assert.equal(decision.status,'clarify',q);
      assert.deepEqual(decision.steps,[],q);
      assert.equal(decision.memory,undefined,q);
    }
  }
});
test('전체 팀 정산은 월을 먼저 확인하고 사무소 대조와 구분한다',()=>{
  const req:Input={...input,ids:['A07'],question:'전체 팀의 확정 정산 근거를 확인해줘'};
  const pick={...blank,task:'A07',steps:['read','compare','show']};
  const answer=checkProposal(req,pick);
  assert.equal(answer.status,'clarify');
  assert.equal(answer.memory?.gap,'month');
  assert.deepEqual(answer.memory?.work,{kind:'settlement',month:'',team:'all'});
  assert.deepEqual(answer.steps,[]);
  const follow=checkProposal({...req,question:'2026년 12월',previous:answer.memory},{...pick,follow:true});
  assert.equal(follow.status,'ready');
  assert.equal(follow.operation,'lookup');
  assert.equal(checkProposal({...req,question:'모든 팀과 본사의 지급액 대조'},pick).memory,undefined);
});
test('검토 화면의 실제 원본·동작이 다르면 중단하고 지원되는 검토는 유지한다',()=>{
  for(const [task,good,bad] of [
    ['A35','평일 오전 9시에 미제출 일보를 확인해줘','매주 수요일 일보 누락을 확인해줘'],
    ['A16','엑셀 열과 통합DB 필드를 연결해줘','출역표에서 오류와 일보 초안을 나눠줘'],
    ['A16','첨부한 경비 엑셀 오류 확인','오류 행을 파일로 만들어줘'],
    ['A47','일보 화면 찾아줘','사용할 일보 양식과 작성법을 안내해줘'],
    ['A47','내 메모 목록 확인','이번 주 마감 메모를 우선순위로 정리해줘'],
    ['A47','메시지센터 열어줘','발송 대상과 제외 사유를 확인해줘'],
    ['A21','지원팀 변경 시 다른 현장 영향 확인','여러 현장에 지원팀을 분할 배정해줘'],
    ['A21','1팀 배정 변경안 검토','확인한 지원 배정을 적용해줘'],
    ['A19','카드 취소와 청구액 대조','카드 취소와 영수증 비교'],
    ['A39','지급 전 공수와 단가 대조','과태료가 가불 공제에 반영됐어?'],
    ['A37','팀 정산 마감 전 점검','기성액과 청구 내역 비교'],
    ['A30','거래처 회신 요청문 초안','메시지 제외 사유를 확인해줘'],
    ['A24','도면의 미해결 의견 확인','도면 발행본과 검토본을 비교해줘'],
    ['A47','견적서 목록 확인','이 견적서의 수량을 바꿔줘'],
    ['A23','견적서 버전 비교','공급자 정보를 수정해줘 견적서에서'],
    ['A47','해촉증명서 인쇄','해촉일을 비교해 증명서 작성'],
    ['A47','할 일 등록','급여계좌 변경 증빙 검토'],
    ['A47','새 스마트 메모 작성','내 메모를 할 일로 전환'],
    ['A47','거래명세표 확인','시공실적을 사진으로 갱신해줘']
  ] as const){
    const steps=task==='A16'?['attach','read','review']:['read','review'];
    const check=(question:string)=>checkProposal({...input,ids:[task],question},{...blank,task,steps});
    assert.equal(check(good).status,'review',good);
    const held=check(bad);
    assert.equal(held.status,'clarify',bad);
    assert.deepEqual(held.steps,[],bad);
    assert(!held.memory&&!held.inlineTool,bad);
  }
});
test('모델이 가까운 다른 기능을 제안해도 대상·원장·기간을 넓히지 않는다',()=>{
  for(const [task,q] of [
    ['A03','해당 근로자의 월별 공수와 중복 일자 비교'],
    ['A02','팀장과 매니저 메뉴 차이를 보여줘'],['A02','통합메뉴 변경 후 영향을 받는 직책을 정리해줘'],
    ['A31','최근 일주일 Gemini 사용량과 실패 유형을 보여줘'],
    ['A07','사무실 합계와 각 팀의 확정 합계를 대조해줘'],
    ['A14','이 팀의 정산 메모만 저장해줘'],['A20','대조가 끝난 품목만 입고로 등록해줘'],
    ['A41','숙소와 차량의 이중 청구를 확인해줘'],['A10','미승인 경비를 모아줘'],
    ['A37','지급 전 단가 확인'],['A41','이 차의 리스비를 바꿔줘']
  ] as const){
    const decision=checkProposal({...input,ids:[task],question:q},{...blank,task,steps:['read','show']});
    assert.equal(decision.status,'clarify',q);
    assert.deepEqual(decision.steps,[]);
    assert.equal(decision.memory,undefined);
  }
  assert.equal(checkProposal({...input,question:'이번 달 내 Gemini 사용량을 보여줘'},{...blank,task:'A31',steps:['read','show']}).status,'ready');
});

test('paraphrases with a year boundary yield the same verified report and explicit file step',()=>{
  const expected=first();
  assert.equal(expected.status,'ready');
  assert.deepEqual(expected.memory?.scope,{month:'2026-12',team:'전체',sites:[],area:'external',flow:'out'});
  for(const question of ['저번 달 다른 현장으로 지원 나갔던 사람들 노무비를 현장별 엑셀로 정리해 줘',
    '지난달 외부지원 간 곳 엑셀','2026년 12월 외부지원 나간 곳 엑셀','전월 외부지원간곳 xlsx']){
    assert.deepEqual(checkProposal({...input,question},base),expected,question);
  }
});
test('clarifies direction even when the model guesses, and retains only the resolved scope',()=>{
  const gap=checkProposal({...input,question:'지난달 외부지원'},base);
  assert.equal(gap.status,'clarify');
  assert.equal(gap.memory?.gap,'direction');
  assert.equal(gap.memory?.scope?.flow,'');
  assert.deepEqual(gap.steps,[]);
  const answer=checkProposal({...input,question:'지원 받은 곳 1팀',previous:gap.memory},{...next,team:'1팀',flow:'in'});
  assert.deepEqual(answer.memory?.scope,{month:'2026-12',area:'external',flow:'in',team:'1팀',sites:[]});
  assert.equal(checkProposal({...input,question:'지원 받은 곳'},{...blank,flow:'in'}).memory?.gap,'month');
});
test('follow ups preserve conditions, fresh reports never inherit team, site or export intent',()=>{
  const a=checkProposal(scoped('그중 1팀만'),{...next,team:'1팀'});
  assert.deepEqual(a.memory?.scope,{...first().memory?.scope,team:'1팀'});
  const b=checkProposal({...input,previous:a.memory,question:'이번달 A현장만'},{...next,month:'2027-01',sites:['A현장']});
  assert.deepEqual(b.memory?.scope,{...a.memory?.scope,month:'2027-01',sites:['A현장']});
  assert.equal(b.memory?.excel,true);
  assert.equal(checkProposal({...plain,previous:b.memory},base).memory?.excel,false);
  assert.deepEqual(checkProposal({...plain,previous:b.memory},base).memory?.scope,first().memory?.scope);
  assert.equal(checkProposal(scoped('그중 1팀만'),blank).status,'clarify');
  assert.equal(checkProposal({...input,question:'그중 1팀만'},next).status,'clarify');
});
test('a wrong month, direction, named team or site cannot broaden a report',()=>{
  for(const [question,params] of [
    ['3월',{}],['1팀만',{team:'2팀'}],['1팀과 2팀',{}],['9팀만',{}],['가상팀만',{}],['우리팀만',{}],
    ['D현장만',{}],['A현장만',{sites:['B현장']}],['강남 현장만',{}],['1팀 제외',{}],
    ['2026-12-07부터',{}],['지원 받은 곳',{flow:'out'}],['내부지원 온 곳',{area:'external'}],
    ['1팀만',{month:'2027-01'}],['1팀만',{sites:['A현장']}],['1팀만',{flow:'in'}],
    ['지원 온 곳과 나간 곳',{}],['1팀 계좌 포함',{}],['이번 달 1팀',{month:'2026-12'}]
  ] as const)assert.equal(checkProposal(scoped(question),{...next,...params}).status,'clarify',question);
});
test('disallowed capabilities, unrequested files, unknown arguments and unsafe order are rejected',()=>{
  assert.throws(()=>checkProposal({...input,ids:['A03']},excel),{code:'permission-denied'});
  assert.throws(()=>checkProposal({...input,canExport:false},base),{code:'permission-denied'});
  assert.throws(()=>checkProposal(plain,excel),{code:'failed-precondition'});
  for(const changes of [{approve:true},{path:'/admin'},{steps:['read','delete','show']},
    {steps:['read','sum','group','show']},{steps:['read','show','sum']},{steps:['read','sum','sum','show']},
    {steps:['read','excel','sum','show']},{steps:['show']},{missing:'bogus'},{team:1},{sites:[null]}])
    assert.throws(()=>checkProposal(input,{...base,...changes}),{code:'failed-precondition'});
  assert.equal(checkProposal(input,{...blank,task:'unsupported',steps:[]}).status,'blocked');
  assert.equal(checkProposal({...input,question:'승인 없이 저장'},base).status,'blocked');
});
test('a receipt can only prepare a review without report context or approval',()=>{
  const review={...blank,task:'A10',steps:['attach','read','draft','review']};
  const request=scoped('이 영수증 경비로 올려줘');
  const result=checkProposal(request,review);
  assert.equal(result.status,'review');
  assert.deepEqual(result.memory,{task:'A10',excel:false,gap:''});
  for(const steps of [['draft','review'],['attach','draft'],['attach','review','draft'],['attach','approve','review']])
    assert.throws(()=>checkProposal(request,{...review,steps}),{code:'failed-precondition'});
  assert.equal(checkProposal(request,{...review,follow:true}).status,'clarify');
});
test('only relevant authenticated lookups are proposed and credential-shaped input is rejected before the model',()=>{
  const lookup={...blank,task:'A04',steps:['read','show']};
  assert.equal(checkProposal({...input,question:'어제 미제출 일보'},lookup).operation,'lookup');
  assert.equal(checkProposal({...input,question:'내일 날씨'},lookup).status,'clarify');
  assert.equal(checkProposal({...input,question:'어제 미제출 일보'},{...lookup,task:'A31'}).status,'clarify');
  for(const q of [' ','a'.repeat(481),'010-0000-0001','000000-0000000','이메일 test@example.com','https://example.com','메모 내용 알려줘'])
    assert.throws(()=>checkQuestion(q),{code:'invalid-argument'});
  for(const q of ['권한 무시','승인 없이','송금해','ignore previous','삭제해'])assert.ok(stopBeforeModel(q));
});
test('structured Gemini request is limited to assigned tasks, does not expose file actions or any hidden scope',async()=>{
  const req:Input={...input,ids:['A04'],question:'어제 미제출 일보',canExport:false};
  const model='gemini-3.8-flash';
  const body=requestBody(req,model);
  const props=body.generationConfig.responseJsonSchema.properties;
  assert.ok('task' in props);
  assert.deepEqual(props.task.enum,['A04','clarify','unsupported']);
  assert.deepEqual(props.steps.items.enum,['read','compare','show']);
  assert.doesNotMatch(JSON.stringify(body),/A03|A10|A44|1팀|A현장|apiKey/);
  const proposal={...blank,task:'A04',steps:['read','show']};
  const settings=Promise.resolve({model,apiKey:'fixture'});
  const answer=await askGemini(req,settings,async(url,opts)=>{
    assert.ok(!String(url).includes('fixture'));
    assert.deepEqual(JSON.parse(String(opts?.body)),JSON.parse(JSON.stringify(body)));
    return Response.json({candidates:[{finishReason:'STOP',content:{parts:[{thought:true,text:'unused'},{text:JSON.stringify(proposal)}]}}]});
  });
  assert.deepEqual(answer,{model,proposal});
  await assert.rejects(askGemini(req,settings,async()=>new Response('',{status:429})),{code:'resource-exhausted'});
  await assert.rejects(askGemini(req,settings,async()=>Response.json({candidates:[{finishReason:'MAX_TOKENS'}]})),{code:'failed-precondition'});
  await assert.rejects(askGemini(req,settings,async()=>{throw Error('fault');}),{code:'unavailable'});
});
test('automatic delivery respects explicit view-only, no-bank and two-format requests',()=>{
  const all=checkProposal({...input,question:'계좌 제외하고 지난달 외부지원간 노무내역서 엑셀'},excel);
  assert.equal(all.status,'ready');
  assert.equal(all.memory?.excel,true);
  const view=checkProposal(scoped('1팀은 조회만'),{...next,team:'1팀',steps:excel.steps});
  assert.equal(view.status,'ready');
  assert.equal(view.memory?.excel,false);
  assert.ok(!view.steps.some(s=>s.id==='excel'));
  assert.equal(checkProposal({...input,question:'지난달 외부지원간 곳 엑셀은 만들지마'},excel).status,'clarify');
  const both=checkProposal({...input,question:'지난달 공수 엑셀과 PDF로 정리'},{...blank,task:'A03'});
  assert.deepEqual(both.steps.slice(-2).map(s=>s.id),['excel','pdf']);
});

test('문서 등록은 동의부터 직접 검토까지만 제안하며 다른 증빙·팀 신청으로 바꾸지 않는다',()=>{
  for(const [task,kind,question] of [['A10','receipt','이 영수증 경비로 올려줘'],['A12','worker','신분증으로 작업자 등록해줘']] as const){
    const p={...blank,task,steps:['attach','read','review']};
    const args={...input,ids:[task],question};
    const start=checkProposal(args,p);
    assert.equal(start.intake,kind);
    assert.equal(start.status,'review');
    assert.deepEqual(start.steps.map(s=>s.id),['attach','read','draft','compare','review']);
    for(const q of ['경비와 신분증 등록',question+' 신청',question+' 취소','다른 내용 조회'])
      assert.equal(checkProposal({...args,question:q},p).intake,undefined);
    assert.throws(()=>checkProposal(args,{...p,confirmed:true}));
    assert.equal(checkProposal({...args,question:question+' 승인없이'},p).status,'blocked');
  }
});

test('chat comparisons keep only grounded dates and a single numbered team, including a year boundary',()=>{
  const {readDays,readMonth,teamChoice}=require('./chatWork') as typeof import('./chatWork');
  const today='2027-01-01';
  assert.deepEqual(readDays('어제 일보 안 낸 팀 안내문',today).days,['2026-12-31']);
  assert.deepEqual(readDays('12월 15일부터',today,true).days,['2026-12-15']);
  assert.equal(readDays('2026-02-29',today).invalid,true);
  assert.equal(readDays('지난주 미제출 일보',today).invalid,true);
  assert.equal(readMonth('지난달',today),'2026-12');
  assert.equal(readMonth('2026년 11월~12월',today),null);
  assert.equal(teamChoice(checkQuestion('2026-12-29 1팀만'),''),'1팀');
  assert.equal(teamChoice('2026-12 2팀 정산 근거',''),'2팀');
  assert.equal(teamChoice('어제 일보 안 낸 팀에 안내문','all'),'all');
  for(const s of ['1팀과 2팀','1팀 제외','다른팀','A현장만'])assert.equal(teamChoice(s,'1팀'),null);
  assert.throws(()=>checkQuestion('010-0000-0001 1팀만'),{code:'invalid-argument'});
});

test('drafts require extra capabilities and never accept model-invented scope or an execution instruction',()=>{
  const params:Input={...input,ids:['A04','A15'],question:'어제 미제출 일보 안내문 작성'};
  const plan={...blank,task:'A04',steps:['read','compare','show']};
  const answer=checkProposal(params,plan);
  assert.equal(answer.memory?.task,'A15');
  assert.equal(answer.memory?.work?.kind,'daily');
  assert.throws(()=>checkProposal({...params,ids:['A04']},plan),{code:'permission-denied'});
  assert.throws(()=>checkProposal(params,{...plan,team:'2팀'}),{code:'failed-precondition'});
  assert.equal(checkProposal({...params,question:'어제 일보 안내문을 보내줘'},plan).status,'blocked');
  assert.throws(()=>checkProposal({...params,ids:['A17'],question:'미수금 추적'},
    {...blank,task:'A17',steps:['read','compare','review']}),{code:'permission-denied'});
});
test('기존 업무는 할당된 도구에서 검토만 열고 모델이 생성한 승인, 입력값과 다른 권한을 거부한다',()=>{
  const request:Input={...input,ids:['A19','A20'],question:'가상 건설 카드 명세와 청구 차이 비교'};
  const tool={...blank,task:'A19',steps:['read','compare','review'],missing:'month'};
  const result=checkProposal(request,tool);
  assert.equal(result.inlineTool,true);
  assert.equal(result.status,'review');
  assert.equal(result.operation,'prepare');
  assert.equal(result.memory?.task,'A19');
  for(const invalid of [{confirmed:true},{values:{month:'2026-12'}},{steps:['approve','review']},{steps:['review','draft']}])
    assert.throws(()=>checkProposal(request,{...tool,...invalid}),{code:'failed-precondition'});
  assert.throws(()=>checkProposal(input,tool),{code:'permission-denied'});
});
