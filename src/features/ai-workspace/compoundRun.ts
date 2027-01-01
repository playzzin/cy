import {callAgent,Feature} from './AgentAccess';
import {autoCompare,chatValues} from './operationChat';
import {Choices,forms,Report,Values} from './operations';
import {compareEstimates,Snapshot} from './operationResults';
import {hubRequest} from './workHubModel';
import type {AiResponse,AiResult} from './contract';
import type {WorkspaceClient} from './service';
import type {Batch,BatchJob,ChatPlan} from './ExecutionPlan';
import type {Activity} from './executionTrace';
import type {ChatPoint} from './conversation';
import {checkWork,checkedRead} from './checkedRead';
import {ActionResult,handleAgentAction} from './agentActions';
import {checkMonthlySource,Delivery,prepareMonthlyDelivery,prepareAnalysisDelivery,Run,requestFile,wantsDownload} from './agentDelivery';
import {isReviewTool} from './WorkspaceTools';
import {retryRead} from './recovery';

export type Outcome={
  plan:ChatPlan; files:Delivery[]; summary:string; state:'done'|'attention'|'review'|'clarify'|'closed';
  action?:ActionResult;result?:AiResult;pending?:AiResponse;comparison?:Report;
};
export type Progress={
  batch:Batch; items:Outcome[]; selected:number; running?:number; failed?:number; remember:boolean;
};
type Context={
  client:WorkspaceClient;features:Feature[];manage?:boolean;log:Activity;run:Run;
  remember:boolean;watch?:(promise:Promise<ChatPoint|undefined>)=>void;
  publish:(state:Progress)=>void;
};
const mismatch=():never=>{throw new Error('업무 순서나 권한이 바뀌어 후속 실행을 중단했습니다. 다시 요청해 주세요.');};
const totalRows=(r:AiResult)=>r.evidence?.rows.length??r.missingBilling?.teams.length??r.reconciliation?.rows.length??
  r.settlement?.rows.length??(r.plan.operation==='search'?r.records.length:r.rows.length);

// Reuse the existing read-only form resolvers. Never guess a company, a card or
// a version. An ambiguous choice must return to the normal review panel.
async function compare(job:BatchJob,plan:ChatPlan,ctx:Context):Promise<Outcome|undefined>{
  const kind=job.feature;
  if((kind!=='cardCheck'&&kind!=='estimateDiff')||!autoCompare(kind,job.text))return;
  const invoke=<T,>(action:'options'|'details'|'check',data:Values)=>
    retryRead(()=>ctx.run.step(()=>callAgent<T>({kind,action,data},'aiAgentOperations')),
      ctx.run.check,note=>ctx.log.stage(note));
  ctx.log.stage('허용된 비교 대상 확인');
  const params={date:'',tenant:'',site:'',report:'',estimate:'',plan:''};
  const options=await invoke<Choices>('options',params);
  const match=chatValues(kind,job.text,options);
  const choices=kind==='estimateDiff'&&match.estimate?{...options,
    ...await invoke<Choices>('details',{...params,estimate:match.estimate})}:options;
  const values=chatValues(kind,job.text,choices);
  if(!forms[kind].fields.every(([name])=>!!values[name]))return;
  ctx.log.stage('선택한 두 원본의 차이 대조');
  const comparison=kind==='cardCheck'?await invoke<Report>('check',{...values,version:''}):
    compareEstimates(await invoke<Snapshot>('check',{...values,snapshot:values.base}),
      await invoke<Snapshot>('check',values));
  if(comparison.saved||comparison.receipt||!Array.isArray(comparison.metrics)||!comparison.title)return mismatch();
  const point=plan.point;
  const saved=point&&await ctx.run.step(()=>hubRequest<{point:ChatPoint}>('keepComparison',
    {id:point.id,version:point.version,values}));
  return {plan:{...plan,status:'ready',operation:'lookup',inlineTool:undefined,point:saved?.point,
    steps:plan.steps.filter(s=>s.id!=='review')},files:[],comparison,state:'done',
    summary:[comparison.title,...comparison.metrics.slice(0,3).map(pair=>pair.join(' '))].join(' · ')};
}

async function perform(job:BatchJob,plan:ChatPlan,ctx:Context):Promise<Outcome>{
  const {client,features,manage,run,log}=ctx;
  if(plan.batch||plan.task!==job.task||plan.feature!==job.feature||!plan.token||!plan.feature||
    !features.includes(plan.feature)||job.review!==(plan.status==='review'))return mismatch();
  const files:Delivery[]=[];
  const base={plan,files,summary:plan.message};
  if(plan.status==='clarify')return {...base,state:'clarify'};
  if(plan.status==='review'){
    if(plan.operation!=='prepare'||plan.delivery||plan.workflow||plan.monthly)return mismatch();
    if(plan.intake){
      if(plan.feature!==plan.intake||!(plan.intake==='receipt'?['A09','A10']:['A11','A12']).includes(job.task))return mismatch();
    }else if(!plan.inlineTool||!isReviewTool(plan.feature,features))return mismatch();
    const compared=await compare(job,plan,ctx);
    if(compared)return compared;
    return {...base,state:'review',summary:plan.intake?'증빙 첨부와 동의가 필요합니다. 등록 전입니다.':'직접 검토가 필요합니다. 저장하거나 전송하지 않았습니다.'};
  }
  if(plan.status!=='ready'||plan.inlineTool||plan.intake)return mismatch();
  if(plan.workflow){
    const verdict=checkWork(plan.workflow);
    return {...base,state:verdict.status==='attention'?'attention':'done'};
  }
  if(plan.monthly){
    const r=plan.monthly.report;
    if(plan.delivery)files.push(await prepareMonthlyDelivery(plan,run,s=>log.stage(s)));
    if(r.count&&plan.steps.some(s=>s.id==='excel')&&!files.length)return mismatch();
    const team=plan.monthly.desk.teams.find(t=>t.id===r.filter.team)?.name||'전체 팀';
    return {...base,state:'done',summary:r.count?r.filter.month+' · '+team+' · '+r.days+'공수 · '+
      (r.amount+r.extra).toLocaleString('ko-KR')+'원':'지원 내역 0건 · 파일 생성 생략'};
  }
  if(plan.operation==='lookup'){
    log.stage('업무 권한과 원본 확인');
    const action=await run.step(()=>handleAgentAction(job.text,features,manage,job.task));
    if(!action||action.monthly)return mismatch();
    const summary=job.task==='A45'&&action.items?.[1]?action.title+' · '+action.items[1].split(' · ')[0]:action.title;
    return {...base,action,summary,state:'done'};
  }
  if(plan.operation!=='analysis')return mismatch();
  log.stage('요청 범위로 원본 분석');
  const response=await run.step(()=>client.analyze({question:job.text,...(plan.point?{conversationToken:plan.token}:{})}));
  if(response.status==='saved'||response.status==='clarification'){
    return {...base,state:'clarify',pending:response,summary:response.message||'분석 대상을 직접 확인해 주세요.'};
  }
  const result=response.result;
  if(!result)return mismatch();
  if(result.completeness!=='complete')return {...base,state:'clarify',result,summary:'원본 일부가 누락되어 출력과 후속 업무를 중단했습니다.'};
  if(totalRows(result)){
    for(const {id} of plan.steps){
      if(id!=='excel'&&id!=='pdf')continue;
      if(!features.includes('export'))return mismatch();
      log.stage((id==='excel'?'엑셀':'PDF')+' 생성과 원본 대조');
      files.push(await prepareAnalysisDelivery(client,result,id==='excel'?'xlsx':'pdf',run));
    }
  }
  return {...base,state:'done',result,summary:result.summary};
}

// One Gemini plan, one foreground run and one verified step at a time. A delivery
// stays with its own proof. Never download before the entire batch is checked.
export async function runBatch(batch:Batch,ctx:Context,completed:Outcome[]=[]):Promise<Progress>{
  const {jobs,id}=batch;
  const {run,features,log,publish,remember,watch}=ctx;
  if(!id||!Array.isArray(jobs)||jobs.length<2||jobs.length>5||jobs.some(j=>!j.text||!j.task||
    !j.title||!features.includes(j.feature))||completed.length>=jobs.length)return mismatch();
  const items=[...completed];
  for(let index=items.length;index<jobs.length;index++){
    const job=jobs[index];
    try{
      run.check();
      if(index>0&&job.follow&&!['done','attention'].includes(items[index-1].state))return mismatch();
      publish({batch,remember,items:[...items],selected:-1,running:index});
      log.stage((index+1)+'/'+jobs.length+' · '+job.title);
      const plan=await checkedRead(job.text,undefined,features,run,log,{part:{id,index},remember,watch});
      run.check();
      const result=await perform(job,plan,ctx);
      run.check();
      items.push(result);
      const waiting=result.state==='review'||result.state==='clarify';
      log.finish(waiting?'waiting':result.state==='attention'?'attention':'done',
        waiting?'직접 확인 대기':result.files.length?'파일 대조 완료':'결과 확인');
      if(waiting)break;
    }catch(error){
      // The caller drops updates from cancelled runs. A timeout still needs a terminal state.
      publish({batch,remember,items:[...items],selected:-1,failed:index});
      throw error;
    }
  }
  const downloads=items.flatMap((item,index)=>item.files.map(file=>({item,index,file})));
  if(!completed.length&&downloads.length===1&&items.every(i=>i.state==='done'||i.state==='attention')){
    const {item,index,file}=downloads[0];
    if(wantsDownload(jobs[index].text,jobs.map(job=>job.text).join(' '))){
      log.stage('다운로드 직전 원본 재확인');
      try{
        const notice=(note:string)=>log.stage(note);
        if(item.plan.monthly)await retryRead(()=>run.step(()=>checkMonthlySource(item.plan)),run.check,notice);
        else if(!item.result||(await retryRead(()=>run.step(()=>ctx.client.verifyDelivery(item.result!.id)),
          run.check,notice)).verifiedId!==item.result.id)
          return mismatch();
        run.check();
      }catch(e){
        // Never retain a stale file or a pending status after a failed final proof.
        throw Object.assign(new Error(e instanceof Error?e.message:'전달 직전 원본 확인에 실패했습니다. 다시 요청해 주세요.'),
          {code:'failed-precondition'});
      }
      try{
        item.files=[requestFile(file,run)];
        log.finish('done','브라우저에 다운로드 요청');
      }catch{log.finish('attention','파일 받기에서 직접 확인해 주세요.');}
    }
  }
  return {batch,remember,items,selected:items.length-1};
}
