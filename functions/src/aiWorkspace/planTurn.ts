import {owner as billingOwner} from './billingTransfer/store';
import {reviewFromChat} from './billingTransfer/engine';
import type {https} from 'firebase-functions/v1';
import {readWork} from './chatWorkRead';
import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {askGemini,shortReply,checkProposal,checkQuestion,Memory,stopBeforeModel,stopped,toolFor} from './chatPlan';
import {tasks} from './workCatalog';
import {getPart,issueSeries,Part,Series,unpackPlan} from './compoundPlan';
import {digest,reject} from './intakeFields';
import {context as monthlyAccess,inLab} from './monthlySupport/access';
import {monthAt,sites,teams,criteria} from './monthlySupport/ledger';
import {supportPreview} from './monthlySupport/preview';

import {Access,Authorize,Point,revisionOf,expired,checkpoint,choosePoint,describePoint,pointAllowed,ensureKeep,maxPoints,
  resumeText,restoration,validId} from './chatMemory';
import {validatePlan} from './domain';
import {validateConditions} from './workConditions';
import {Source} from './operations/common';
import type {AiPlan} from './contract';
export type {Access} from './chatMemory';

type Turn={key:string;expires:number;scope:string;revision:string;memory:Memory;pointId?:string;
  pending?:{anchor:string;binding:string;resume?:boolean};transferProof?:string;fileProof?:string;checks?:number};
type History={minute:number;requests:number;turns:Turn[];points?:Point[];cleared?:string;series?:Series[]};
const ttl=10*60*1000;
const historyRef=(uid:string)=>admin.firestore().doc('server_settings/ai_workspace').collection('agent_plan_contexts').doc(digest(uid));
const empty={minute:0,requests:0,turns:[]};
const visible=(state:History,access:Access,scope:string,now:number)=>
  (state.points||[]).filter(p=>pointAllowed(p,access,scope,now));
const snapshot=(points:Point[])=>digest(JSON.stringify(points.map(p=>[p.id,p.version,p.state])));

function authorizedCatalog(access:Access){
  // The sandbox has one report source; never substitute the legacy external-support link.
  return access.ids.filter(id=>id!=='A05'&&id!=='A06');
}
export async function planTurn(uid:string, input:{question:unknown;previous?:unknown;staged?:unknown;remember?:unknown;reference?:unknown;version?:unknown;part?:Part}, authorize:Authorize,
    generate=askGemini, clock=Date.now,context?:https.CallableContext){
  if(!inLab())return reject('permission-denied','대화형 실행 계획은 검증 환경에서만 사용할 수 있습니다.');
  if(input.staged!==undefined&&input.staged!==true)return reject('invalid-argument','요청 단계를 확인해 주세요.');
  const referenced=input.reference!==undefined||input.version!==undefined;
  const member=input.part!==undefined;
  if(member&&(!input.staged||referenced||input.previous!==undefined))return expired();
  if(input.remember!==undefined&&(input.remember!==true||!input.staged)||referenced&&(!input.staged||input.previous!==undefined))return expired();
  const question=checkQuestion(input.question);
  const token=input.previous;
  if(token!==undefined&&(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token)))return expired();
  const db=admin.firestore();
  const ref=historyRef(uid);
  const read=async(tx:FirebaseFirestore.Transaction)=>{
    const access=await authorize(tx);
    const state=((await tx.get(ref)).data()||empty) as History;
    const now=clock(),turns=state.turns.filter(t=>t.expires>now);
    const scope=revisionOf(access);
    if(input.remember||referenced)ensureKeep(access);
    const points=visible(state,access,scope,now);
    const selected=referenced?choosePoint(points,input.reference,input.version):undefined;
    const part=member?getPart(state.series,input.part,scope,now,monthAt(now),question,!!input.remember):undefined;
    const previous=part?.proposal.follow?part.queue.parent:token;
    const prior:Turn=selected?{key:'',expires:selected.expires,scope,revision:'',memory:selected.memory,pointId:selected.id}:
      turns.find(t=>t.key===previous);
    if(prior?.pointId&&!points.some(p=>p.id===prior.pointId))return expired();
    if((previous||part?.proposal.follow)&&(!prior||prior.pending||prior.scope!==scope))return expired();
    return {access,scope,now,prior,turns,part,state:{...state,points}};
  };
  if(stopBeforeModel(question))return stopped();
  const before=await db.runTransaction(async tx=>{
    const {access,scope,now,prior,turns,state,part}=await read(tx);
    if(part)return {access,scope,now,prior,part,cleared:state.cleared};
    const minute=Math.floor(now/60000);
    const requests=state.minute===minute?state.requests+1:1;
    if(requests>16)return reject('resource-exhausted','계획 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
    tx.set(ref,{...state,minute,requests,turns,series:(state.series||[]).filter(s=>s.expires>now&&s.scope===scope)});
    return {access,scope,now,prior,cleared:state.cleared};
  });
  const args={question,ids:authorizedCatalog(before.access),canExport:before.access.canExport,
    anchor:monthAt(before.now),previous:before.prior?.memory,compound:!!input.staged&&!member&&!referenced};
  if(!args.ids.length)return reject('permission-denied','계획을 세울 수 있는 업무가 없습니다.');
  const generated=before.part?{model:before.part.queue.model,proposal:before.part.proposal}:
    (input.staged&&shortReply(args))||await generate(args);
  const {model}=generated;
  const parsed=unpackPlan(args,generated.proposal);
  if(parsed.stop)return parsed.stop;
  const jobs=parsed.prepared;
  if(jobs){
    const id=randomUUID();
    return db.runTransaction(async tx=>{
      const {scope,now,state}=await read(tx);
      if(before.scope!==scope||before.cleared!==state.cleared||monthAt(now)!==args.anchor)return expired();
      const series=issueSeries(id,scope,args.anchor,model,now,jobs,!!input.remember,before.prior?.key);
      tx.set(ref,{...state,series:[...(state.series||[]).slice(-2),series]});
      return {status:'ready',model,title:'복합 업무',message:'요청하신 업무를 순서대로 진행합니다.',steps:[],
        batch:{id,jobs:jobs.map(j=>j.info)}};
    });
  }
  const proposal=parsed.single;
  const {memory,...decision}=checkProposal(args,proposal);
  const key=randomUUID();
  return db.runTransaction(async tx=>{
    const {scope,prior,turns,now,state,part}=await read(tx);
    if(before.scope!==scope||before.cleared!==state.cleared||monthAt(now)!==args.anchor)return expired();
    const base={...decision,model,follow:!!prior&&(proposal as {follow?:boolean}).follow===true};
    if(!memory){
      if(token)tx.set(ref,{...state,turns:turns.filter(t=>t.key!==token)});
      return base;
    }
    const task=memory.task;
    if(!args.ids.includes(task))return expired();
    if(part){
      if(++part.queue.next===part.queue.items.length)state.series=state.series.filter(s=>s.id!==part.queue.id);
      else {part.queue.pending=true;part.queue.parent=key;}
    }
    // Resolve only whitelisted selectors while planning. The ledger read, approval and
    // file proofs still require a separate, live request.
    let point:Point|undefined;
    if(input.remember){
      const resolved=memory.work&&await readWork(tx,uid,now,question,memory.work,context,true);
      const frozen=resolved?{...memory,work:resolved.state,gap:resolved.messageOnly?'scope' as const:'' as const}:memory;
      point=checkpoint(scope,now,frozen,decision,base.follow?prior?.pointId:undefined);
      if(point)state.points=[point,...state.points].slice(0,maxPoints);
    }
    const saved=point?{point:describePoint(point)}:{};
    if(input.staged&&decision.status==='ready'&&(task==='A44'||memory.work)){
      // This is not a result or a conversation continuation. A one-use read ticket binds
      // the exact question, account, month and permitted plan, never raw model output.
      const next=turns.filter(t=>t.key!==token).slice(-5);
      next.push({key,scope,revision:prior?.revision||'',memory,expires:now+90000,...(point?{pointId:point.id}:{}),
        pending:{anchor:args.anchor,binding:digest(key+question)}});
      tx.set(ref,{...state,turns:next});
      return {...base,...saved,task,feature:tasks[task][0],readTicket:key};
    }
    const result=await readAndRemember(tx,{uid,now,state,scope,question,prior,memory,context,point,ready:decision.status==='ready',seriesKey:part&&key});
    return {...base,...result};
  });
}

type ReadInput={uid:string;now:number;state:History;scope:string;question:string;prior?:Turn;memory:Memory;seriesKey?:string;
  context?:https.CallableContext;point?:Point;ready:boolean};
async function readAndRemember(tx:FirebaseFirestore.Transaction,
    {uid,now,state,scope,question,prior,memory,context,point,ready,seriesKey}:ReadInput){
  const task=memory.task,key=randomUUID();
  let revision='';
  let monthly;
  if(task==='A44'){
    const a=await monthlyAccess(tx,uid,now);
    const {months,company,anchor,canExport,canVoice,canBank}=a;
    revision=a.revision;
    if(prior?.revision&&prior.revision!==revision)return expired();
    if(ready){
      const filter=monthlyFilter(memory,months);
      monthly={desk:{months,company,anchor,revision,canExport,canVoice,canBank,teams,sites},
        report:supportPreview(a,filter)};
    }
  }
  const work=ready&&memory.work?await readWork(tx,uid,now,question,memory.work,context):undefined;
  const stored=work?{...memory,work:work.state,gap:work.messageOnly?'scope' as const:'' as const}:memory;
  // Advance only the matching transaction. A pending read must finish before its
  // successor can be claimed. Do not consume a preceding step's file proof.
  for(const queue of state.series||[]){
    if(queue.pending&&queue.parent===(seriesKey||prior?.key)){
      queue.parent=key;
      queue.pending=false;
    }
  }
  const expires=Math.min(now+ttl,point?.expires??Infinity);
  // One-use, per-user references. Retain no chat text, amounts, ERP rows, document images or approvals.
  const next=state.turns.filter(t=>(seriesKey||t.key!==prior?.key)&&t.expires>now).slice(-5);
  const fileProof=memory.excel&&monthly?.report.count&&monthly.desk.canExport?monthly.report.proof:'';
  const transferProof=work&&'transferProof' in work&&typeof work.transferProof==='string'&&work.transferProof;
  if(point){
    point.memory=stored;
    if(ready&&(monthly||work))point.state=stored.gap?'waiting':'checked';
  }
  next.push({key,scope,revision,expires,memory:stored,...(point?{pointId:point.id}:{}),...(transferProof?{transferProof}:{}),...(fileProof?{fileProof,checks:0}:{})});
  tx.set(historyRef(uid),{...state,turns:next});
  return {task,feature:tasks[task][0],output:toolFor(task).output,token:key,...(point?{point:describePoint(point)}:{}),
    validForMs:expires-now,...(transferProof?{transferReview:true}:{}),...(work?{message:work.message,status:work.messageOnly?'clarify':'ready',
      ...('workflow' in work?{workflow:work.workflow}:{})}:{}),...(monthly?{monthly}:{}),...(fileProof?{delivery:true}:{})};

}

// Read only when the browser is still waiting. A second caller, changed scope or expired
// request cannot replay a read, obtain an approval or synthesize a new follow-up token.
export async function runPlannedRead(uid:string,input:{question:unknown;ticket:unknown},authorize:Authorize,
    clock=Date.now,context?:https.CallableContext){
  const {ticket}=input;
  if(!inLab()||typeof ticket!=='string'||!/^[a-f0-9-]{36}$/.test(ticket))return expired();
  const question=checkQuestion(input.question);
  return admin.firestore().runTransaction(async tx=>{
    const access=await authorize(tx);
    const state=(await tx.get(historyRef(uid))).data() as History|undefined;
    const prior=state?.turns.find(t=>t.key===ticket);
    const now=clock(),scope=revisionOf(access);
    if(!state||!prior?.pending||prior.scope!==scope||prior.expires<=now||prior.pending.anchor!==monthAt(now)||
      !access.ids.includes(prior.memory.task)||prior.pending.binding!==digest(ticket+question))return expired();
    const point=prior.pointId?visible(state,access,scope,now).find(p=>p.id===prior.pointId):undefined;
    if(prior.pointId&&!point)return expired();
    return readAndRemember(tx,{uid,now,state,scope,question:prior.pending.resume?'':question,prior,
      memory:prior.memory,context,point,ready:true});
  });
}

// Opening an approval panel consumes exactly one verified preview. No conditions, account,
// confirmation or plan from the browser are accepted. The ledger mutation is a separate RPC.
export async function prepareTransferReview(uid:string,token:unknown,authorize:Authorize,clock=Date.now){
  if(!inLab()||typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token))return expired();
  const ref=historyRef(uid);
  return admin.firestore().runTransaction(async tx=>{
    const access=await authorize(tx);
    const history=(await tx.get(ref)).data() as History|undefined;
    const turn=history?.turns.find(t=>t.key===token);
    const now=clock();
    if(!access.ids.includes('A41')||!history||!turn||turn.pending||turn.expires<=now||turn.scope!==revisionOf(access)||
      (turn.pointId&&!visible(history,access,turn.scope,now).some(p=>p.id===turn.pointId))||
      !turn.transferProof||turn.memory.task!=='A41'||turn.memory.work?.kind!=='transfer')return expired();
    const {day,from,to,ids}=turn.memory.work;
    const review=await reviewFromChat(await billingOwner(tx,uid),{day,from,to,ids},now,turn.transferProof);
    tx.update(ref,{turns:history.turns.filter(t=>t.key!==token)});
    return review;
  });
}

function monthlyFilter(memory:Memory,months:string[]){
  const s=memory.scope;
  if(!s?.flow||!s.month)return expired();
  const direction=s.area==='internal'?(s.flow==='out'?'internalOut':'internalIn'):(s.flow==='out'?'external':'incoming');
  return criteria({month:s.month,team:s.team==='전체'?'all':teams.find(t=>t.name===s.team)?.id,
    direction,sites:s.sites.map(name=>sites.find(site=>site.name===name)?.id),accounts:false},months);
}

// Reuse only the scope issued by this user's plan. No client filter, bank flag or implied manual confirmation.
export async function verifyDelivery(uid:string,input:{token?:unknown;proof?:unknown},authorize:Authorize,clock=Date.now){
  if(!inLab())return reject('permission-denied','자동 파일 대조는 검증 환경에서만 사용할 수 있습니다.');
  const {token,proof}=input;
  if(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token)||typeof proof!=='string'||!proof)return expired();
  const ref=historyRef(uid);
  return admin.firestore().runTransaction(async tx=>{
    const access=await authorize(tx);
    if(!access.canExport||!access.ids.includes('A44'))return reject('permission-denied','현재 직책은 지원 내역을 출력할 수 없습니다.');
    const history=(await tx.get(ref)).data() as History|undefined;
    const now=clock();
    const turn=history?.turns.find(t=>t.key===token);
    if(!history||!turn||turn.pending||turn.expires<=now||turn.scope!==revisionOf(access)||turn.memory.task!=='A44'||
        (turn.pointId&&!visible(history,access,turn.scope,now).some(p=>p.id===turn.pointId))||
        !turn.memory.excel||turn.memory.gap||turn.fileProof!==proof)return expired();
    if((turn.checks??0)>=5)return reject('resource-exhausted','파일 확인 횟수를 초과했습니다. 원본을 다시 조회해 주세요.');
    const a=await monthlyAccess(tx,uid,now);
    if(!a.canExport||a.revision!==turn.revision)return expired();
    const report=supportPreview(a,monthlyFilter(turn.memory,a.months));
    if(!report.count||report.proof!==proof||report.filter.accounts)return expired();
    tx.update(ref,{turns:history.turns.map(t=>t.key===token?{...t,checks:(t.checks??0)+1}:t)});
    // The client compares the decoded workbook with the authorized source again, including row-level evidence.
    return report;
  });
}

// A checkpoint is not an execution token. Resuming exchanges its version for a fresh
// server-side scope. Concurrent resumes cannot issue two tickets for the same version.
export async function conversation(uid:string,input:{action:string;id?:unknown;version?:unknown;snapshot?:unknown;values?:unknown},
    authorize:Authorize,clock=Date.now){
  if(!inLab())return reject('permission-denied','이전 대화는 검증 환경에서만 사용할 수 있습니다.');
  const ref=historyRef(uid);
  return admin.firestore().runTransaction(async tx=>{
    const access=await authorize(tx);
    ensureKeep(access);
    const scope=revisionOf(access),now=clock();
    const state=((await tx.get(ref)).data()||empty) as History;
    const points=visible(state,access,scope,now);
    const turns=state.turns.filter(t=>t.expires>now&&t.scope===scope&&(!t.pointId||points.some(p=>p.id===t.pointId)));
    const list=(items:Point[])=>({items:items.map(describePoint),snapshot:snapshot(items)});
    if(input.action==='history'){
      if(points.length!==(state.points||[]).length||turns.length!==state.turns.length)tx.set(ref,{...state,points,turns});
      return list(points);
    }
    if(input.action==='clearChats'){
      if(input.snapshot!==snapshot(points))return expired();
      tx.set(ref,{...state,points:[],series:[],turns:turns.filter(t=>!t.pointId),cleared:randomUUID()});
      return list([]);
    }
    const p=choosePoint(points,input.id,input.version);
    const remaining=turns.filter(t=>t.pointId!==p.id);
    if(input.action==='forgetChat'){
      const next=points.filter(item=>item.id!==p.id);
      tx.set(ref,{...state,points:next,turns:remaining});
      return list(next);
    }
    if(input.action==='pauseChat'){
      p.state='paused';
      p.version=randomUUID();
      tx.set(ref,{...state,points,turns:remaining});
      return {point:describePoint(p)};
    }
    const kind=tasks[p.memory.task][0];
    const comparison=async (values:unknown)=>{
      if(kind!=='cardCheck'&&kind!=='estimateDiff')return expired();
      const resolved=await validateConditions(new Source(admin.firestore(),tx),kind,values);
      // No labels, numbers, amounts or approval fields. These are scoped primary keys.
      return resolved.values;
    };
    if(input.action==='keepComparison'){
      if(p.comparison||p.state!=='review'||!turns.some(t=>t.pointId===p.id&&!t.pending))return expired();
      p.comparison=await comparison(input.values);
      p.version=randomUUID();
      p.state='checked';
      tx.set(ref,{...state,points,turns});
      return {point:describePoint(p)};
    }
    if(input.action!=='resumeChat')return expired();
    const minute=Math.floor(now/60000);
    const requests=state.minute===minute?state.requests+1:1;
    if(requests>16)return reject('resource-exhausted','대화 재개 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
    const base=restoration(p);
    const restored=p.comparison?await comparison(p.comparison):undefined;
    const read=base.status==='ready'&&('operation' in base&&base.operation!=='analysis');
    if(p.memory.scope){
      const access=await monthlyAccess(tx,uid,now);
      if(p.memory.scope.month&&!access.months.includes(p.memory.scope.month))
        return reject('failed-precondition','이전 월은 현재 조회 범위를 벗어났습니다. 조회할 월을 다시 지정해 주세요.');
    }
    p.version=randomUUID();
    p.state=restored?'checked':read?'planned':base.status==='review'?'review':base.status==='clarify'?'waiting':'checked';
    const key=randomUUID(),validForMs=Math.min(p.expires-now,read?90000:ttl);
    const next:Turn={key,scope,pointId:p.id,memory:p.memory,revision:'',expires:now+validForMs,
      ...(read?{pending:{anchor:monthAt(now),binding:digest(key+resumeText),resume:true}}:{})};
    tx.set(ref,{...state,minute,requests,points,turns:[...remaining.slice(-5),next]});
    return {...base,point:describePoint(p),...(restored?{comparison:restored}:{}),...(read?{readTicket:key}:{token:key,validForMs})};
  });
}

// The analysis service supplies the resolved plan in the same transaction as its
// successful read. Never copy free-text filter labels, report titles or raw prompts.
export async function noteAnalysis(tx:FirebaseFirestore.Transaction,uid:string,key:unknown,plan:AiPlan){
  if(!inLab()||!validId(key)||!['aggregate','search'].includes(plan.operation)||plan.filters.some(f=>!f.id||/(?:\d[-.]*){9}|@/.test(f.id))||
    plan.status&&!['재직','퇴사','active','inactive'].includes(plan.status))return;
  const ref=historyRef(uid);
  const data=(await tx.get(ref)).data() as History|undefined;
  const now=Date.now();
  const turn=data?.turns.find(t=>t.key===key&&t.expires>now&&!t.pending);
  if(!turn?.pointId||toolFor(turn.memory.task).operation!=='analysis'||turn.memory.work)return;
  const p=data?.points?.find(item=>item.id===turn.pointId&&item.scope===turn.scope&&item.expires>now);
  if(!p||p.state==='paused')return;
  if(p.analysis)return;
  p.analysis=validatePlan({...plan,filters:plan.filters.map(({id,entity})=>({id,entity,name:''})),
    report:{...plan.report,title:'',format:'none'},clarification:''});
  p.state='checked';
  tx.update(ref,{points:data!.points});
}
