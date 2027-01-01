import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import * as admin from 'firebase-admin';
import type {Generate,Goal,Grant} from './plan';
import type {Report} from '../menuReports/table';
import type {Stamp} from './execute';
if(!admin.apps.length)admin.initializeApp({projectId:'demo-cy-agent-loop-unit'});
const {planGoal,nextTools,reads}:typeof import('./plan')=require('./plan');
const {ready,mayExport,compareHours,peak}:typeof import('./execute')=require('./execute');
const now=Date.parse('2027-01-12T09:00:00+09:00');
const grant:Grant={routes:Object.fromEntries(reads.map(k=>[k,'/'+k])),scope:'mock',output:true,convert:true};
const fake=(tools:string[],observe?:(msg:string)=>void):Generate=>async make=>{
  const body=make('gemini-3.8-flash');
  observe?.(JSON.stringify(body));
  const intent=JSON.parse(JSON.parse(JSON.stringify(body)).contents[0].parts[0].text).limits;
  return {model:'test',proposal:{tools,...(intent?{intent}:{})}};
};
const plan=async(q:string,keys:string[],g=grant,prior?:Goal)=>(await planGoal(q,g,now,prior,fake(keys))).goal;
test('월별 지원 내역의 팀 조건만 변경하면 기존 파일 형식만 유지하고 방향과 권한을 재검증한다',async()=>{
  const original=await plan('지난달 외부지원간 노무내역서를 엑셀로 저장해 줘',['external','excel']);
  assert.equal(original.download,true);
  for(const tools of [['external'],['external','excel']]){
    const next=await plan('그중 1팀만',tools,grant,original);
    assert.equal(next.filter.month,'2026-12');
    assert.equal(next.filter.team,'1팀');
    assert.deepEqual(next.tools,['external','excel']);
    assert.equal(next.download,false);
  }
  await assert.rejects(plan('그중 1팀만',['incoming','excel'],grant,original));
  await assert.rejects(plan('그중 1팀만',['external'],{...grant,output:false},original));
  assert.deepEqual((await plan('그중 1팀만 화면으로만',['external'],grant,original)).tools,['external']);
});
test('금액 열이 없거나 대상이 특정인인 집계는 파일과 원장 실행 전에 거부한다',async()=>{
  await assert.rejects(plan('지난달 현장별 공수와 일보 노무비를 비교해줘',['team','site','hours']));
  await assert.rejects(plan('지난달 현장별 공수와 일보 금액을 보여줘',['site']));
  await assert.rejects(plan('지난달 현장별 공수와 노무비를 엑셀로 만들어줘',['site','excel']));
  for(const query of ['지난달 가상철수의 공수만 보여줘','지난달 공수 중 가상철수만 보여줘','지난달 공수 가상철수만']){
    await assert.rejects(plan(query,['team']));
    await assert.rejects(plan(query+' 엑셀로',['site','excel']));
  }
});
test('몇 명 질문은 인원을 집계하고 특정인의 공수는 조회나 엑셀 준비 전에 멈춘다',async()=>{
  const headcount=await plan('지난달 1팀에 몇 명이 출역했어?',['team']);
  assert.equal(headcount.filter.team,'1팀');
  await assert.rejects(plan('지난달 1팀에 몇 명이 출역했어?',['site']));
  await assert.rejects(plan('지난달 A현장에 몇 명이 일했어?',['team']));
  assert.deepEqual((await plan('지난달 현장별 공수 자료로 뽑아줘 엑셀',['site','excel'])).tools,['site','excel']);
  const picked=await plan('지난달 A현장에 몇 명이 일했어?',['site']);
  assert.equal(picked.filter.site,'A현장');
  assert.equal((await plan('지난달 1팀 전체 공수',['team'])).filter.team,'1팀');
  assert.deepEqual((await plan('지난달 팀별 공수와 현장별 공수를 대조해서 맞으면 엑셀로 정리해줘',['team','site','hours','excel'])).tools,['team','site','hours','excel']);
  assert.equal((await plan('지난달 A현장 전체 공수',['site'])).filter.site,'A현장');
  assert.deepEqual((await plan('이번 달 현장별로 몇 명이 일했는지 보여줘',['site'])).tools,['site']);
  for(const q of ['지난달 내 공수만 엑셀로','가상철수 씨의 지난달 공수 보여줘','내가 일한 지난달 공수 보여줘','한 사람의 공수만 조회']){
    let called=false;
    await assert.rejects(planGoal(q,grant,now,undefined,fake(['team'],()=>{called=true;})),/개인 공수/);
    assert.equal(called,false);
  }
  await assert.rejects(plan('그중 내 공수만 엑셀로',['team','excel'],grant,headcount),/개인 공수/);
});
test('출역자별 공수는 확정 일보 원본이 필요하고 개인 지시는 집계로 바꾸지 않는다',async()=>{
  for(const q of ['지난달 작업자별 출역일보 보여줘','지난달 작업자별 공수 알려줘','지난달 근로자별 공수 알려줘','지난달 개인별 공수 조회']){
    for(const keys of [['team'],['site'],['daily','site']])await assert.rejects(plan(q,keys),q);
    assert.deepEqual((await plan(q,['daily'])).tools,['daily']);
    await assert.rejects(plan(q+' 엑셀로',['team','excel']));
    assert.deepEqual((await plan(q+' PDF로',['daily','pdf'])).tools,['daily','pdf']);
  }
  await assert.rejects(plan('지난달 개인 공수 보여줘',['team']),/개인 공수/);
  await assert.rejects(plan('지난달 개인 공수 보여줘',['daily']),/개인 공수/);
  await assert.rejects(plan('지난달 근로자별 공수 합산',['daily']));
  assert.deepEqual((await plan('지난달 현장별 실제 공수 보여줘',['site'])).tools,['site']);
});
test('작업자별 후속 지시나 상세 일보는 이전 합계를 다시 쓰거나 파일로 내보내지 않는다',async()=>{
  const first=await plan('지난달 팀별 공수 보여줘',['team']);
  for(const [q,extra] of [['그중 1팀만 작업자별로 보여줘',''],['그중 작업자별로 엑셀로 뽑아줘','excel']] as const){
    const suffix=extra?[extra]:[];
    await assert.rejects(plan(q,['team',...suffix],grant,first));
    const report=await plan(q,['daily',...suffix],grant,first);
    assert.deepEqual(report.tools,['daily',...suffix]);
    assert.equal(report.filter.month,first.filter.month);
    assert.equal(report.filter.team,extra?'':'1팀');
  }
  const two=await plan('지난달 1팀과 3팀만 팀별 공수',['team']);
  const changed=await plan('그중 작업자별로 PDF로',['daily','pdf'],grant,two);
  assert.deepEqual(changed.range?.teams,['1팀','3팀']);
  await assert.rejects(plan('그중 2팀만 작업자별로',['daily'],grant,two));
  for(const q of ['지난달 1팀 출역일보','지난달 A현장 상세 출역일보','지난달 1팀 확정 일보','지난달 일보 상세']){
    for(const agg of ['team','site']){
      await assert.rejects(plan(q+' 보여줘',[agg]));
      await assert.rejects(plan(q+'를 엑셀로',[agg,'excel']));
    }
    assert.deepEqual((await plan(q+' 엑셀로',['daily','excel'])).tools,['daily','excel']);
  }
  assert.deepEqual((await plan('지난달 공수가 가장 높은 팀의 상세 일보',['team','peakTeam'])).tools,['team','peakTeam']);
  assert.deepEqual((await plan('지난달 공수가 제일 높은 현장 상세 일보',['site','peakSite'])).tools,['site','peakSite']);
});
test('두 방향의 지원 요청은 소속과 두 원본이 모두 일치할 때만 처리한다',async()=>{
  const both='지난달 외부지원 간 곳과 온 곳을 팀별로 분리해줘';
  const expected=['external','incoming'];
  assert.deepEqual((await plan(both,expected)).tools,expected);
  await assert.rejects(plan(both,['external']));
  await assert.rejects(plan(both,['internalOut','internalIn']));
  await assert.rejects(plan('외부지원 간 곳만',expected));
  await assert.rejects(plan('지난달 지원 현황 보여줘',['incoming']));
});
const team='지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 엑셀로 정리해줘';
const list=['team','site','hours','excel'];
const status=(tool:string,state:Stamp['state']='ok'):Stamp=>({tool,state,count:2,proof:'mock'});

test('제외 대상과 기존 선택 범위가 후속 파일 및 저장 계획에서 되살아나지 않는다',async()=>{
  const access={...grant,save:true};
  for(const [tool,first,omit,other,choice,restore,all] of [
    ['team','지난달 팀별 공수를 보여줘','2팀은 빼고 보여줘','2팀','1팀과 3팀만','2팀 다시 포함','전체 팀'],
    ['site','지난달 현장별 공수를 보여줘','B현장을 제외해줘','B현장','A현장과 C현장만','B현장 다시 포함','전체 현장']
  ]){
    const g=await plan(first,[tool],access);
    const skip=await plan(omit,[tool],access,g);
    const narrowed=await plan(choice,[tool],access,g);
    for(const prefix of ['그중','이 중','그 결과 중']){
      await assert.rejects(plan(prefix+other+'만 엑셀로 만들어줘',[tool,'excel'],access,skip));
      await assert.rejects(plan(prefix+other+'만 메모에 남겨줘',[tool,'draftMemo'],access,narrowed));
    }
    assert.equal((await plan(restore,[tool],access,skip)).range,undefined);
    assert.equal((await plan(all,[tool],access,skip)).range,undefined);
  }
});

test('팀별 연결표는 ID로 모으고 한쪽에 없는 자료는 0과 구별한다',()=>{
  const {teamCosts}=require('./teamCosts');
  const scope={month:'2026-12',team:'',site:''};
  const team={key:'team',scope,columns:[{sum:'공수'}],totals:[1.5],
    rows:[{id:'t1',team:'1팀',cells:[1.5]},{id:'t2',team:'2팀',cells:[0]}]};
  const bill={key:'room',scope,title:'숙소 청구',columns:[{sum:'원'}],totals:[150],rows:[
    {teamId:'t1',team:'1팀',cells:[50]},{teamId:'t3',team:'3팀',cells:[100]},{teamId:'t1',team:'1팀',cells:[0]}]};
  const result=teamCosts([bill,team]);
  assert.deepEqual(result.rows.map((r:{cells:unknown[]})=>r.cells),[['1팀',1.5,50,50],['2팀',0,'—','—'],['3팀','—',100,100]]);
  assert.deepEqual(result.totals,['합계',1.5,150,150]);
  assert.throws(()=>teamCosts([team,{...bill,totals:[151]}]));
  assert.throws(()=>teamCosts([team,{...bill,scope:{...scope,month:'2026-11'}}]));
  bill.rows[1].team='1팀';
  assert.throws(()=>teamCosts([team,bill]));
});

test('명시한 목적지만 파일 이후 초안으로 연결하고 다음 대화가 승인을 상속하지 않는다',async()=>{
  const access={...grant,save:true};
  const question='지난달 팀별 공수와 숙소·차량 청구액을 한 표로 정리해서 엑셀로 만들고 결과를 할 일과 스마트 메모에 남겨줘';
  const steps=['team','room','vehicle','teamCosts','excel','draftTodo','draftMemo'];
  const g=await plan(question,steps,access);
  assert.deepEqual(ready(g,steps.slice(0,4).map(k=>status(k))),['excel']);
  assert.deepEqual(ready(g,steps.slice(0,5).map(k=>status(k))),steps.slice(-2));
  await assert.rejects(plan(question,steps,grant));
  await assert.rejects(plan(question,steps.slice(0,-1),access));
  await assert.rejects(plan(question,steps.filter(s=>s!=='teamCosts'),access));
  await assert.rejects(plan(question,steps,{...access,routes:{...access.routes,todo:''}}));
  await assert.rejects(plan('지난달 팀별 공수', ['team','draftTodo'],access));
  await assert.rejects(plan('지난달 팀별 공수를 승인 없이 메모에 저장해줘',['team','draftMemo'],access));
  const follow=await plan('그 결과를 스마트 메모에 남겨줘',['team','room','vehicle','teamCosts','draftMemo'],access,g);
  assert(!follow.tools.includes('draftTodo'));
  assert.deepEqual(follow.filter,g.filter);
  assert.deepEqual((await plan('그중 1팀만 다시 보여줘',steps.slice(0,4),access,g)).tools,steps.slice(0,4));
  const conditional=await plan('지난달 팀별 공수와 현장별 공수를 대조하고 맞으면 할 일로 등록해줘',
    ['team','site','hours','draftTodo'],access);
  assert.equal(conditional.when,'match');
});

test('요청에서 이름, 팀 번호, 금액, 실제 행과 경로를 모델에 전달하지 않는다',async()=>{
  let raw='';
  const {goal}=await planGoal('가상사원 지난달 9팀 숙소와 차량 청구액 합산해줘',grant,now,undefined,
    fake(['vehicle','room','charges'],s=>raw=s));
  assert.match(raw,/숙소/);
  assert.doesNotMatch(raw,/가상사원|9팀|\/vehicle|\/room|mock/);
  assert.deepEqual(goal.filter,{month:'2026-12',team:'9팀',site:''});
  assert.deepEqual(goal.tools,['vehicle','room','charges']);
  const decision=await nextTools(goal,[{tool:'vehicle',state:'ok',count:42}],['room'],fake(['room'],s=>raw=s));
  assert.deepEqual(decision.tools,['room']);
  assert.match(raw,/42/);
  assert.doesNotMatch(raw,/9팀|2026-12/);
  await assert.rejects(nextTools(goal,[],['room'],fake(['charges'])));
});

test('실행 가능한 원본만 먼저 선택하고 중복, 미요청 작업과 자료 확대를 차단한다',async()=>{
  const g=await plan(team,list);
  assert.equal(g.when,'match');
  assert.deepEqual(ready(g,[]),['team','site']);
  assert.deepEqual(ready(g,[status('site')]),['team']);
  assert.deepEqual(ready(g,[status('team'),status('site')]),['hours']);
  for(const bad of [[],['clarify'],['unsupported'],['team','site','team','hours','excel'],
    ['team','hours','site','excel'],['team','excel','hours','site'],['team','site','excel'],
    ['team','daily','hours','excel'],['save','team'],['team','site','hours','pdf'],['team','site','room','hours','excel']])
    await assert.rejects(plan(team,bad));
  await assert.rejects(plan(team,list,{...grant,output:false}));
  await assert.rejects(plan(team,list,{...grant,routes:{team:'/team'}}));
  await assert.rejects(plan('지난달 외부지원 간 곳 엑셀로',['incoming','excel']));
  await assert.rejects(plan('지난달 숙소와 차량 합산해줘',['room','vehicle']));
  await assert.rejects(plan('지난달 자재 입출고 차액',['inbound']));
});

test('후속 필터와 출력 조건은 보존하고 저장·발급은 검토 앞에서 멈춘다',async()=>{
  const g=await plan(team,list);
  const narrowed=await plan('그중 1팀만 다시 보여줘',list.slice(0,-1),grant,g);
  assert.equal(narrowed.filter.team,'1팀');
  assert.equal(narrowed.filter.month,'2026-12');
  assert.deepEqual(narrowed.tools,list.slice(0,-1));
  assert.equal((await plan('그 결과 PDF로 만들어줘',[...list.slice(0,-1),'pdf'],grant,g)).when,'match');
  await assert.rejects(plan('그중 1팀만 다시 보여줘',['team'],grant,g));
  await assert.rejects(plan('그중 1팀만 다시 보여줘',['room'],grant,g));
  assert.deepEqual((await plan('재직증명서 PDF로 출력해줘',['working','review'])).tools,['working','review']);
  await assert.rejects(plan('재직증명서 PDF로 출력해줘',['working','pdf']));
  await assert.rejects(plan('견적서로 거래명세표 초안',['estimate','review'],{...grant,convert:false}));
  await assert.rejects(plan('상세견적서로 거래명세표 만들어줘',['estimate','review']));
  for(const q of ['지난달과 이번달','영수증 등록','팀별 공수 지워줘','2팀 3팀','이번달 빼고','주소 목록','자료 이메일 발송','메모를 카톡에 보내줘']){
    let called=false;
    await assert.rejects(planGoal(q,grant,now,undefined,fake(['team'],()=>called=true)));
    assert(!called);
  }
});

test('집계로 대상을 정한 뒤 해당 팀 청구만 허용한다',async()=>{
  const q='지난달 공수가 가장 많은 팀의 숙소와 차량 청구액을 합산해줘';
  const tools=['team','topTeam','room','vehicle','charges'];
  const g=await plan(q,tools);
  assert.deepEqual(ready(g,[]),['team']);
  assert.deepEqual(ready(g,[status('team')]),['topTeam']);
  assert.deepEqual(ready(g,[status('team'),status('topTeam')]),['room','vehicle']);
  await assert.rejects(plan(q,['room','team','topTeam','vehicle','charges']));
  await assert.rejects(plan(q,['team','room','vehicle','peakTeam','charges']));
  await assert.rejects(plan(team,['team','site','daily','hours','excel']));
});

test('합계 불일치, 조건 반전, 동점과 빈 결과는 실제 관찰에 따라 처리한다',async()=>{
  const g=await plan(team,list);
  const annual=await plan(team.replace('맞으면','다르면'),list);
  assert(!mayExport(g,[status('hours','different')]));
  assert(mayExport(annual,[status('hours','different')]));
  assert(!mayExport(annual,[status('hours','match')]));
  assert(!mayExport(g,[status('hours','match'),status('team','empty')]));
  assert(!mayExport(g,[status('hours','match'),status('peakTeam','tie')]));
  const report=(n:number,team='')=>({scope:{month:'2026-12',site:'',team},key:'team',
    columns:[{label:'이름'},{label:'공수',sum:'공수'}],totals:['합계',n+1],rows:[
      {id:'r1',cells:['1팀',n]},{id:'r2',cells:['2팀',1]}
    ]} as Report);
  assert.equal(compareHours([report(1),report(2)]).state,'different');
  assert.equal(compareHours([report(1),report(1)]).state,'match');
  assert.throws(()=>compareHours([report(1),report(1,'1팀')]));
  assert.throws(()=>compareHours([report(1),{...report(1),totals:['합계',4]}]));
  assert.equal(peak(report(1)),undefined);
  assert.deepEqual(peak(report(1.5)),{label:'1팀',n:1.5});
  await assert.rejects(plan('지난달 공수가 가장 높은 팀 일보',['team','daily','peakTeam']));
});
test('표현이 달라도 범위·파일 조건을 유지하고 모델이 제외 조건을 풀면 보류한다',async()=>{
  for(const t of ['2팀 말구','2팀 외에','2팀을 제회하고','B현장 말구','B현장 외의']){
    await assert.rejects(plan('지난달 '+t+' 팀별 공수 엑셀로',['team','excel']),/범위/);
  }
  const q='저번 달 팀 단위로 공슈를 2팀은 빼구 엑쎌로 뽑아봐';
  const goal=await plan(q,['team','excel']);
  assert.deepEqual(goal.range?.omitTeams,['2팀']);
  assert.equal(goal.filter.month,'2026-12');
  await assert.rejects(planGoal(q,grant,now,undefined,async()=>({model:'test',proposal:{tools:['team','excel'],
    intent:{teams:'all',sites:'all',period:'month',item:'all',output:'xlsx'}}})),/해석한 범위/);
});
