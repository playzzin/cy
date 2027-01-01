import {ChatPoint,findHistory,memoryIntent,pointRequest,Recall,resolveMemory,resumeText} from './conversation';
import {retryRead} from './recovery';
import type {Workflow} from './ChatWork';
import type {ChatPlan} from './ExecutionPlan';
import type {Run} from './agentDelivery';
import type {Activity} from './executionTrace';
import type {Feature} from './AgentAccess';
import {hubRequest} from './workHubModel';

function ensure(ok:unknown):asserts ok{
  if(!ok)throw Object.assign(new Error('조회 조건이나 상세 합계가 일치하지 않아 결과 전달을 멈췄습니다. 원본을 다시 조회해 주세요.'),{code:'failed-precondition'});
}
const sum=<T,>(rows:T[],field:(item:T)=>number)=>rows.reduce((n,row)=>n+field(row),0);
const units=(n:number)=>Math.round(n*1000)/1000;
const count=(n:number)=>Number.isSafeInteger(n)&&n>=0;
const proof=(note:string,needsReview=false)=>({note,status:needsReview?'attention' as const:'done' as const});

// Recalculate from the displayed detail before releasing a result or starting a writer.
// An actual business discrepancy is a finding, not a malformed report.
export function checkSupport({report:r,desk}:NonNullable<ChatPlan['monthly']>){
  const filter=r.filter;
  const outgoing=filter.direction==='external'||filter.direction==='internalOut';
  const known=new Set(desk.teams.map(t=>t.name));
  const team=desk.teams.find(t=>t.id===filter.team)?.name;
  const items=r.sheets.flatMap(s=>s.rows);
  ensure(['external','incoming','internalOut','internalIn'].includes(filter.direction));
  ensure(filter.sites.every(id=>desk.sites.some(s=>s.id===id)));
  ensure(!filter.accounts&&desk.months.includes(filter.month)&&(filter.team==='all'||!!team));
  ensure(new Set(r.sheets.map(s=>s.id)).size===r.sheets.length);
  ensure(r.count===items.length&&r.workers===new Set(items.map(i=>i.workerId)).size&&new Set(items.map(i=>i.id)).size===r.count);
  for(const s of r.sheets){
    ensure(s.rows.length&&desk.sites.some(x=>x.id===s.id&&x.name===s.name)&&(!filter.sites.length||filter.sites.includes(s.id)));
    for(const row of s.rows){
      const from=known.has(row.teamName),to=known.has(row.target);
      ensure(row.id&&row.workerId&&row.site===s.id&&row.date.startsWith(filter.month+'-')&&row.teamName!==row.target);
      ensure(filter.direction==='external'?from&&!to:filter.direction==='incoming'?!from&&to:from&&to);
      ensure(!team||team===(outgoing?row.teamName:row.target));
      ensure(row.manDay>0&&row.manDay<=3&&count(row.billingUnitPrice)&&row.billingUnitPrice>0&&count(row.expense)&&
        row.billingAmount===Math.round(row.manDay*row.billingUnitPrice));
    }
    ensure(units(sum(s.rows,i=>i.manDay))===s.days&&sum(s.rows,i=>i.billingAmount)===s.amount&&sum(s.rows,i=>i.expense)===s.extra);
  }
  ensure(units(sum(items,i=>i.manDay))===r.days&&sum(items,i=>i.billingAmount)===r.amount&&sum(items,i=>i.expense)===r.extra);
  return proof(items.length?r.count+'건 · '+r.sheets.length+'개 현장 · 공수와 금액 일치':'조회 0건 · 파일 생성 생략');
}

export function checkWork(work:Workflow){
  if(work.kind==='daily'){
    const {checked,missing,rows,uncertain}=work;
    ensure(count(checked)&&count(uncertain)&&missing<=checked&&missing===sum(rows,r=>r.sites.length));
    const drafts=rows.filter(r=>!!r.draft).length;
    ensure(work.notice||drafts===0);
    return proof('배정 '+checked+'건 · 미제출 '+missing+'건'+(uncertain?' · 확인 필요 '+uncertain+'건':'')+
      (work.notice?' · 안내문 '+drafts+'건, 미발송':''),!!uncertain||(work.notice&&drafts!==rows.length));
  }
  if(work.kind==='settlement'){
    const {counts,rows,absoluteDifference}=work.evidence;
    ensure(Object.values(counts).every(count)&&sum(Object.values(counts),x=>x)===rows.length);
    const statusCounts=new Map<string,number>();
    for(const r of rows){
      statusCounts.set(r.status,(statusCounts.get(r.status)||0)+1);
      if(r.status==='matched'||r.status==='difference'){
        ensure(r.evidenceAmount!==null&&r.settledAmount!==null&&r.difference===r.evidenceAmount-r.settledAmount&&
          (r.status==='matched')===(r.difference===0));
      }else ensure(r.difference===null);
    }
    for(const [key,n] of Object.entries(counts))ensure(n===(statusCounts.get(key)||0));
    ensure(sum(rows,r=>Math.abs(r.difference??0))===absoluteDifference);
    const held=rows.length-counts.matched-counts.difference;
    return proof('근거 일치 '+counts.matched+'건 · 차이 '+counts.difference+'건 · 미판정 '+held+'건',
      !rows.length||!!(counts.difference+held));
  }
  if(work.kind==='balance'){
    const {findings,oldTotal,liveTotal,returned,held}=work.view;
    const comparable=findings.filter(r=>r.status!=='hold');
    ensure(held===findings.length-comparable.length&&returned===comparable.filter(r=>r.status==='returned').length);
    ensure(comparable.every(r=>r.after&&r.trace.every(t=>t.verified)));
    ensure(sum(comparable,r=>r.after!.balance-(r.before?.balance??0))===liveTotal-oldTotal);
    if(!work.view.available)return proof('비교할 거래 없음');
    return proof('잔액 증감 일치 · 재등장 후보 '+returned+'건 · 보류 '+held+'건',!!(returned+held));
  }
  ensure(work.kind==='transfer'&&work.plan.views.length&&!work.plan.reverse&&work.plan.from!==work.plan.to);
  const views=work.plan.views;
  ensure(new Set(views.map(v=>v.id)).size===views.length);
  for(const v of views){
    ensure(v.totals.length===3&&new Set(v.totals.map(t=>t.month)).size===3&&sum(v.totals,t=>t.count)===v.entries.length);
    for(const t of v.totals){
      const items=v.entries.filter(r=>r.month===t.month);
      ensure(items.length===t.count&&sum(items,r=>r.amount)===t.amount&&sum(items,r=>r.moved)===t.moved);
      ensure(sum(items,r=>r.parts.length)===t.afterCount&&sum(t.teams,i=>i.before)===t.amount&&sum(t.teams,i=>i.after)===t.amount);
      for(const r of items)ensure(r.parts.length&&r.parts.every(p=>p.team===r.from||p.team===work.plan.to)&&
        sum(r.parts,p=>p.amount)===r.amount&&
        r.moved===sum(r.parts.filter(p=>p.team!==r.from),p=>p.amount)&&(!(v.hold||r.state==='fixed'||r.state==='hold')||r.moved===0));
    }
  }
  const held=views.filter(v=>v.hold).length;
  return proof('3개월 분할 합계 일치 · 보류 '+held+'건 · 미반영',!!held);
}

const sources:{[task:string]:[string,Workflow['kind']|'monthly']}={
  A04:['확정 배정표와 일보 조회','daily'],A15:['일보 대조와 팀별 안내문 준비','daily'],
  A07:['정산서와 저장 근거 조회','settlement'],A38:['저장본과 미수금 원장 조회','balance'],
  A41:['적용일 전후 청구 원장 조회','transfer'],A44:['월별 일보 조회와 현장별 집계','monthly']
};

type Planned=ChatPlan&{readTicket?:string};
type ReadResult=Pick<ChatPlan,'point'|'task'|'feature'|'token'|'monthly'|'workflow'|'transferReview'|'delivery'|'validForMs'|'output'>
  &{status?:'ready'|'clarify';message?:string};

type Options={remember?:boolean;recall?:Recall;current?:ChatPoint;part?:{id:string;index:number};watch?:(point:Promise<ChatPoint|undefined>)=>void};
export async function checkedRead(question:string,previous:string|undefined,features:Feature[],run:Run,log:Activity,options:Options={}){
  let recall=options.recall;
  if(!options.part&&!recall&&features.includes('save')&&memoryIntent(question)){
    const {items}=await retryRead(()=>run.step(findHistory),run.check,note=>log.stage(note));
    recall=resolveMemory(question,items,options.current);
    log.stage(recall.edit?'저장한 조건과 후속 지시 확인':'이전 대화와 현재 권한 대조');
  }
  const resuming=recall&&!recall.edit;
  if(recall){
    ensure(features.includes('save'));
    question=recall.edit||resumeText;
  }
  const plan=await run.step(()=>{
    const pending=resuming?hubRequest<Planned>('resumeChat',pointRequest(recall!.point)):
      hubRequest<Planned>('plan',{staged:true,question,...(options.remember?{remember:true}:{}),
        ...(options.part?{part:options.part}:recall?{reference:recall.point.id,version:recall.point.version}:previous?{previous}:{})});
    // An interrupted promise may finish in the background. Only retain its safe
    // checkpoint handle, never start a read or a download after cancellation.
    options.watch?.(pending.then(value=>value.point,()=>undefined));
    return pending;
  });
  if(plan.batch){
    ensure(!options.part&&!recall&&plan.status==='ready'&&!plan.token&&!plan.readTicket&&!plan.operation&&
      !plan.workflow&&!plan.monthly&&!plan.intake&&!plan.inlineTool&&!plan.delivery&&!plan.transferReview);
    return plan;
  }
  if(resuming)ensure(plan.point?.id===recall!.point.id&&plan.task===recall!.point.task);
  ensure(!plan.resumedAnalysis||(resuming&&plan.operation==='analysis'&&!plan.readTicket&&
    ['aggregate','search'].includes(plan.resumedAnalysis.operation)));
  if(plan.feature&&!features.includes(plan.feature))throw new Error('현재 직책으로 사용할 수 없는 업무입니다.');
  const {readTicket,task,feature}=plan;
  if(!readTicket){
    // A staged request must never receive unverified ledger data through the plan response.
    ensure(!plan.workflow&&!plan.monthly&&!plan.delivery&&!plan.transferReview);
    return plan;
  }
  ensure(task&&feature&&sources[task]&&plan.status==='ready'&&!plan.token&&!plan.workflow&&!plan.monthly&&!plan.inlineTool&&!plan.intake);
  const [title,kind]=sources[task];
  log.stage(title);
  const data=await retryRead(()=>run.step(()=>hubRequest<ReadResult>('plannedRead',{ticket:readTicket,question})),
    run.check,note=>log.stage(note));
  ensure(data.task===task&&data.feature===feature&&data.token&&data.token!==readTicket);
  if(plan.point)ensure(data.point?.id===plan.point.id&&data.point?.version===plan.point.version);
  const status=data.status||plan.status;
  ensure(status==='ready'||status==='clarify');
  if(status==='clarify'){
    ensure(!data.monthly&&!data.workflow&&!data.delivery&&!data.transferReview);
  }else {
    log.stage('상세 내역과 합계 검증');
    ensure(kind==='monthly'?data.monthly&&!data.workflow:!data.monthly&&data.workflow?.kind===kind);
    ensure(!data.transferReview||kind==='transfer');
    ensure(!data.delivery||(kind==='monthly'&&features.includes('export')&&plan.steps.some(s=>s.id==='excel')));
    const verdict=data.monthly?checkSupport(data.monthly):checkWork(data.workflow!);
    log.finish(verdict.status,verdict.note);
  }
  return {...plan,point:data.point,readTicket:undefined,token:data.token,validForMs:data.validForMs,output:data.output,status,
    message:data.message||plan.message,monthly:data.monthly,workflow:data.workflow,delivery:data.delivery,transferReview:data.transferReview};
}
