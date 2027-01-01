import {checkSupport,checkWork} from './checkedRead';
import type {Workflow} from './ChatWork';
import type {Desk,Report} from './monthlySupportModel';

function report(){
  const desk:Desk={company:'가상',anchor:'2027-01',months:['2026-12'],teams:[{id:'t1',name:'1팀'},{id:'t2',name:'2팀'}],
    sites:[{id:'s1',name:'가상 현장'}],revision:'d',canExport:true,canVoice:false,canBank:false};
  const rows=[{id:'r1',workerId:'w1',workerName:'가상',date:'2026-12-20',site:'s1',manDay:1.5,billingUnitPrice:230000,
    billingAmount:345000,expense:12000,teamName:'1팀',target:'가상 외부팀'}];
  const data:Report={proof:'proof',count:1,days:1.5,amount:345000,extra:12000,workers:1,
    filter:{month:'2026-12',direction:'external',team:'t1',sites:['s1'],accounts:false},
    sheets:[{id:'s1',name:'가상 현장',rows,days:1.5,amount:345000,extra:12000}]};
  return {desk,report:data};
}
test('원본 한 행의 공수·단가부터 시트와 총합까지 독립적으로 확인한다',()=>{
  expect(checkSupport(report()).status).toBe('done');
  const corrupt:((r:Report)=>void)[]=[
    r=>{r.sheets[0].rows[0].billingUnitPrice++;},r=>{r.sheets[0].amount++;},r=>{r.extra++;},r=>{r.days++;},
    r=>{r.workers++;},r=>{r.sheets[0].rows.push(r.sheets[0].rows[0]);},r=>{r.filter.accounts=true;},
    r=>{r.filter.team='t2';},r=>{r.filter.direction='incoming';},r=>{r.filter.sites=['s2'];},
    r=>{r.sheets[0].rows[0].date='2026-11-30';},r=>{r.sheets[0].rows[0].target='2팀';}
  ];
  for(const mutate of corrupt){
    const input=report();
    mutate(input.report);
    expect(()=>checkSupport(input)).toThrow(/합계가 일치하지 않아/);
  }
});
test('일보 누락 수와 팀별 목록을 대조하고 미식별 배정은 검토 대상으로 남긴다',()=>{
  const daily:Workflow={kind:'daily',subject:'가상',notice:true,checked:3,uncertain:0,missing:2,
    rows:[{team:'가상 1팀',sites:['가상 현장','가상 다른현장'],draft:'제출 요청'}]};
  expect(checkWork(daily).status).toBe('done');
  expect(checkWork({...daily,uncertain:1}).status).toBe('attention');
  expect(()=>checkWork({...daily,missing:1})).toThrow();
});
test('정산 금액 차이와 근거 부족을 검증 실패로 간주하지 않는다',()=>{
  const settlement={kind:'settlement',subject:'가상',settlement:{},evidence:{
    counts:{matched:0,difference:1,unavailable:1,noSettlement:0,review:0,invalid:0},absoluteDifference:30000,
    rows:[{status:'difference',settledAmount:150000,evidenceAmount:180000,difference:30000},
      {status:'unavailable',difference:null}]}} as unknown as Extract<Workflow,{kind:'settlement'}>;
  expect(checkWork(settlement).status).toBe('attention');
  settlement.evidence.rows[0].settledAmount=180000;
  expect(()=>checkWork(settlement)).toThrow();
});
test('미수금 보류 건과 변동 없는 잔액은 증감액에서 제외한다',()=>{
  const balance={kind:'balance',view:{available:true,returned:1,held:1,oldTotal:770000,liveTotal:1815000,
    findings:[{status:'returned',before:{balance:0},after:{balance:1045000},trace:[{verified:true}]},
      {status:'hold',before:{balance:5},after:{balance:10}}]}} as unknown as Extract<Workflow,{kind:'balance'}>;
  expect(checkWork(balance).status).toBe('attention');
  balance.view.liveTotal+=5;
  expect(()=>checkWork(balance)).toThrow();
});
test('세 달의 합계가 같아도 보류 자산 이동과 분할 금액 오류를 거부한다',()=>{
  const work={kind:'transfer',plan:{from:'1팀',to:'2팀',reverse:false,views:[{id:'a',hold:'',
    totals:['2026-11','2026-12','2027-01'].map((month,i)=>({month,amount:i===1?100:0,count:i===1?1:0,
      moved:i===1?60:0,afterCount:i===1?2:0,teams:i===1?[{before:100,after:40},{before:0,after:60}]:[]})),
    entries:[{month:'2026-12',from:'1팀',amount:100,moved:60,state:'split',parts:[{team:'1팀',amount:40},{team:'2팀',amount:60}]}]}]}} as unknown as Extract<Workflow,{kind:'transfer'}>;
  expect(checkWork(work).status).toBe('done');
  work.plan.views[0].hold='마감';
  expect(()=>checkWork(work)).toThrow();
  work.plan.views[0].hold='';
  work.plan.views[0].entries[0].parts[0].amount++;
  expect(()=>checkWork(work)).toThrow();
});
