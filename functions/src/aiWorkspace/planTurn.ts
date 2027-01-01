import {owner as billingOwner} from './billingTransfer/store';
import {reviewFromChat} from './billingTransfer/engine';
import type {https} from 'firebase-functions/v1';
import {readWork} from './chatWorkRead';
import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {askGemini,checkProposal,checkQuestion,Memory,stopBeforeModel,stopped,toolFor} from './chatPlan';
import {TaskId,tasks} from './workCatalog';
import {digest,reject} from './intakeFields';
import {context as monthlyAccess,inLab} from './monthlySupport/access';
import {monthAt,sites,teams,criteria} from './monthlySupport/ledger';
import {supportPreview} from './monthlySupport/preview';

export type Access={scope:string;ids:TaskId[];canExport:boolean};
type Authorize=(tx:FirebaseFirestore.Transaction)=>Promise<Access>;
type Turn={key:string;expires:number;scope:string;revision:string;memory:Memory;pending?:{anchor:string;binding:string};transferProof?:string;fileProof?:string;checks?:number};
type History={minute:number;requests:number;turns:Turn[]};
const expired=():never=>reject('aborted','대화가 만료됐거나 권한·원본이 바뀌었습니다. 새로 요청해 주세요.');
const ttl=10*60*1000;
const historyRef=(uid:string)=>admin.firestore().doc('server_settings/ai_workspace').collection('agent_plan_contexts').doc(digest(uid));
const empty={minute:0,requests:0,turns:[]};
const revisionOf=(a:Access)=>digest(JSON.stringify([a.scope,a.ids,a.canExport]));

function authorizedCatalog(access:Access){
  // The sandbox has one report source; never substitute the legacy external-support link.
  return access.ids.filter(id=>id!=='A05'&&id!=='A06');
}
export async function planTurn(uid:string, input:{question:unknown;previous?:unknown;staged?:unknown}, authorize:Authorize,
    generate=askGemini, clock=Date.now,context?:https.CallableContext){
  if(!inLab())return reject('permission-denied','대화형 실행 계획은 검증 환경에서만 사용할 수 있습니다.');
  if(input.staged!==undefined&&input.staged!==true)return reject('invalid-argument','요청 단계를 확인해 주세요.');
  const question=checkQuestion(input.question);
  const token=input.previous;
  if(token!==undefined&&(typeof token!=='string'||!/^[a-f0-9-]{36}$/.test(token)))return expired();
  const db=admin.firestore();
  const ref=historyRef(uid);
  const read=async(tx:FirebaseFirestore.Transaction)=>{
    const access=await authorize(tx);
    const state=((await tx.get(ref)).data()||empty) as History;
    const now=clock(),turns=state.turns.filter(t=>t.expires>now);
    const prior=turns.find(t=>t.key===token);
    const scope=revisionOf(access);
    if(token&&(!prior||prior.pending||prior.scope!==scope))return expired();
    return {access,scope,now,prior,turns,state};
  };
  if(stopBeforeModel(question))return stopped();
  const before=await db.runTransaction(async tx=>{
    const {access,scope,now,prior,turns,state}=await read(tx);
    const minute=Math.floor(now/60000);
    const requests=state.minute===minute?state.requests+1:1;
    if(requests>16)return reject('resource-exhausted','계획 요청이 많습니다. 잠시 후 다시 시도해 주세요.');
    tx.set(ref,{minute,requests,turns});
    return {access,scope,now,prior};
  });
  const args={question,ids:authorizedCatalog(before.access),canExport:before.access.canExport,
    anchor:monthAt(before.now),previous:before.prior?.memory};
  if(!args.ids.length)return reject('permission-denied','계획을 세울 수 있는 업무가 없습니다.');
  const {model,proposal}=await generate(args);
  const {memory,...decision}=checkProposal(args,proposal);
  const key=randomUUID();
  return db.runTransaction(async tx=>{
    const {scope,prior,turns,now,state}=await read(tx);
    if(before.scope!==scope||monthAt(now)!==args.anchor)return expired();
    const base={...decision,model,follow:!!prior&&(proposal as {follow?:boolean}).follow===true};
    if(!memory){
      if(token)tx.set(ref,{...state,turns:turns.filter(t=>t.key!==token)});
      return base;
    }
    const task=memory.task;
    if(!args.ids.includes(task))return expired();
    if(input.staged&&decision.status==='ready'&&(task==='A44'||memory.work)){
      // This is not a result or a conversation continuation. A one-use read ticket binds
      // the exact question, account, month and permitted plan, never raw model output.
      const next=turns.filter(t=>t.key!==token).slice(-5);
      next.push({key,scope,revision:prior?.revision||'',memory,expires:now+90000,
        pending:{anchor:args.anchor,binding:digest(key+question)}});
      tx.set(ref,{...state,turns:next});
      return {...base,task,feature:tasks[task][0],readTicket:key};
    }
    const result=await readAndRemember(tx,{uid,now,state,scope,question,prior,memory,context,ready:decision.status==='ready'});
    return {...base,...result};
  });
}

type ReadInput={uid:string;now:number;state:History;scope:string;question:string;prior?:Turn;memory:Memory;
  context?:https.CallableContext;ready:boolean};
async function readAndRemember(tx:FirebaseFirestore.Transaction,
    {uid,now,state,scope,question,prior,memory,context,ready}:ReadInput){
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
  const work=memory.work&&await readWork(tx,uid,now,question,memory.work,context);
  const stored=work?{...memory,work:work.state,gap:work.messageOnly?'scope' as const:'' as const}:memory;
  const expires=now+ttl;
  // One-use, per-user references. Retain no chat text, amounts, ERP rows, document images or approvals.
  const next=state.turns.filter(t=>t.key!==prior?.key&&t.expires>now).slice(-5);
  const fileProof=memory.excel&&monthly?.report.count&&monthly.desk.canExport?monthly.report.proof:'';
  const transferProof=work&&'transferProof' in work&&work.transferProof;
  next.push({key,scope,revision,expires,memory:stored,...(transferProof?{transferProof}:{}),...(fileProof?{fileProof,checks:0}:{})});
  tx.set(historyRef(uid),{...state,turns:next});
  return {task,feature:tasks[task][0],output:toolFor(task).output,token:key,
    validForMs:ttl,...(transferProof?{transferReview:true}:{}),...(work?{message:work.message,status:work.messageOnly?'clarify':'ready',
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
    return readAndRemember(tx,{uid,now,state,scope,question,prior,memory:prior.memory,context,ready:true});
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
