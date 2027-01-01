import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {randomUUID} from 'node:crypto';
import {withGeminiUsageContext} from '../geminiUsageLogging';
import {scopeFor as accountScope} from '../teamAccountApprovals';
import {requireCurrentReviewer} from '../teamExpenseRequests';
import {currentAgent,readAgentPosition,requireFeature} from './positionPolicy';
import {workspaceRuntimeAllows} from './runtime';
import {conversation,planTurn,prepareTransferReview,runPlannedRead,verifyDelivery} from './planTurn';
import {digest,reject} from './intakeFields';
import {directAccess} from './office';
import {originalAccess} from './operations';
import {chooseTask,isOperation} from './operations/routing';
import {need,Source} from './operations/common';
import {batchTeams} from './receiptChecks';
import {eligible as routineEligible} from './routines/storage';
import {eligible as precloseEligible} from './preclose/store';
import {eligible as balanceEligible} from './balance/store';
import {eligible as payrollEligible} from './payrollClose/store';
import {eligible as correctionEligible} from './dailyCorrection/store';
import {eligible as transferEligible} from './billingTransfer/store';
import {eligible as memoEligible} from './statementMemo/store';
import {eligible as monthlyEligible} from './monthlySupport/access';
import {materialLabEnabled} from './materialSlips/lab';
import {workerLabEnabled} from './workerLab';
import {eligible as workerTeams} from './workerChecks';
import {reviewAccess} from './reviews';
import {describes,featureAllowed,isTask,taskIds,tasks,TaskId} from './workCatalog';
import {validateConditions} from './workConditions';
import {isPersonal,personalMenu,readPersonal} from './personalQueue';
import {menuCommand,menuKeys,menuLab} from './menuCommands';
import {driveCommand,driveKeys} from './screenDrive';
import {pcCommand,pcKeys} from './pcConnection';
import {reportCommand,reportKeys} from './menuReports';
import {agentKeys,agentCommand} from './agentLoop';

const hour=3600000;
type Session=Awaited<ReturnType<typeof currentAgent>>;
type Draft={id:TaskId;revision:string;updatedAt:number;expires:number;values:Record<string,string>;stamp:string};
type Desk={scope:string;pins:TaskId[];recent:TaskId[];drafts:Draft[]};
const deny=():never=>reject('permission-denied','업무와 직책 권한을 다시 확인해 주세요.');
const invalid=():never=>reject('invalid-argument','작업함 요청을 확인해 주세요.');
const allowKeys: Record<string,string[]>={
  ...menuKeys,
  ...driveKeys,
  ...pcKeys,
  ...reportKeys,
  ...agentKeys,
  screenCheck:[],personal:['id'],
  history:[], keepComparison:['id','version','values'], resumeChat:['id','version'],pauseChat:['id','version'],forgetChat:['id','version'],clearChats:['snapshot'],
  plan:['question','previous','staged','remember','reference','version','part'], plannedRead:['question','ticket'], delivery:['token','proof'], transferReview:['token'], list:[], suggest:['question'], open:['id'], pin:['id','pinned'], clear:[],
  keep:['id','revision','values','stamp'],resume:['id','revision'],forget:['id','revision']
};
async function permits(check:()=>Promise<unknown>) {
  try{await check();return true;}
  catch(e){if(e instanceof functions.https.HttpsError&&e.code==='permission-denied')return false;throw e;}
}
async function availableWorker(src:Source,uid:string,profile:FirebaseFirestore.DocumentData){
  if(!workerLabEnabled())return false;
  try{return await permits(()=>workerTeams(src,uid,profile));}
  catch(e){
    if(e instanceof functions.https.HttpsError&&e.code==='failed-precondition')return false;
    throw e;
  }
}
async function available(src:Source,session:Session){
  const {uid,actor,runtime}=session;
  const fresh=await readAgentPosition(uid,src.tx);
  const {actor:active,profile}=fresh;
  if(!active||!profile||active.position.id!==actor.position.id||active.accessRevision!==actor.accessRevision||
     fresh.runtime.revision!==runtime.revision||!workspaceRuntimeAllows(fresh.runtime,uid))return deny();
  requireFeature(active,'read');requireFeature(active,'workHub');
  const permitted=taskIds.filter(id=>featureAllowed(id,active.features));
  const [reviewer,leader,submitter,applicant]=await Promise.all([
    permitted.some(id=>['A09','A10','A11','A12'].includes(id))&&directAccess(profile,'office')&&
      permits(()=>requireCurrentReviewer(src.tx,uid)),
    permitted.includes('A28')&&permits(()=>accountScope(src.tx,uid)),
    permitted.includes('A33')&&permits(()=>batchTeams(src,uid,profile)),
    permitted.includes('A34')&&availableWorker(src,uid,profile),
  ]);
  const ids=permitted.filter(id=>{
    const key=tasks[id][0];
    if(id==='A47')return menuLab(uid,active.dev);
    if(isPersonal(id))return personalMenu(id,fresh.menu,active.position.id);
    if(isOperation(key))return originalAccess(key,profile);
    if(key==='receiptBatch')return submitter;
    if(key==='workerRequest')return applicant;
    if(key==='materialSlip')return materialLabEnabled()&&originalAccess('material',profile);
    if(key==='preclose')return precloseEligible(uid,profile,fresh.menu,active.dev);
    if(key==='balanceWatch')return balanceEligible(uid,profile,active.dev);
    if(key==='payrollClose')return payrollEligible(uid,profile,fresh.menu,active.dev);
    if(key==='dailyCorrection')return correctionEligible(uid,profile,active.dev);
    if(key==='billingTransfer'||key==='billingConsult')return transferEligible(uid,profile,active.dev);
    if(key==='statementMemo')return memoEligible(uid,profile,active.dev);
    if(key==='monthlySupport')return monthlyEligible(uid,profile,active.dev);
    if(key==='dailyRoutine')return routineEligible(profile,fresh.menu);
    if(key==='receipt'||key==='worker')return reviewer;
    if(key==='advance'||key==='memo')return directAccess(profile,'finance');
    if(key==='accountReview')return leader;
    if(key==='bankCheck'||key==='invoiceCheck'||key==='messageDraft')return reviewAccess(key,profile);
    return true;
  });
  // This lab-only card has no saved conditions. Preserve existing pins when the lab becomes available.
  const scopeIds=ids.filter(id=>id<'A34');
  const scope=digest(JSON.stringify([uid,active.position.id,active.accessRevision,runtime.revision,
    profile.companyId,profile.linkedCompanyIds,profile.teamId,profile.linkedWorkerIds,profile.role,
    profile.roles,profile.systemRole,profile.additionalPositions,scopeIds]));
  return {scope,ids,canKeep:active.features.includes('save')};
}

async function transact(session:Session,input:Record<string,any>){
  const db=admin.firestore();
  const ref=db.doc('server_settings/ai_workspace').collection('agent_work_hubs').doc(session.uid);
  return db.runTransaction(async tx=>{
    const src=new Source(db,tx);
    const {ids,scope,canKeep}=await available(src,session);
    const id:unknown=input.id;
    const {action}=input;
    if(allowKeys[action].includes('id')&&(!isTask(id)||!ids.includes(id)))return deny();
    const prior=(await tx.get(ref)).data() as Desk|undefined;
    const current=prior?.scope===scope?prior:{scope,pins:[],recent:[],drafts:[]};
    const now=Date.now();
    const state:Desk={
      scope,pins:current.pins.filter(i=>ids.includes(i)), recent:current.recent.filter(i=>ids.includes(i)),
      drafts:canKeep?current.drafts.filter(d=>ids.includes(d.id)&&d.expires>now):[]
    };
    let restored:Record<string,string>|undefined;
    let restoredStamp='';
    if(action==='clear')state.recent=[];
    if(isTask(id)){
      const key=tasks[id][0];
      if(action==='open'||action==='resume')state.recent=[id,...state.recent.filter(i=>i!==id)].slice(0,8);
      if(action==='pin'){
        if(typeof input.pinned!=='boolean')return invalid();
        state.pins=state.pins.filter(i=>i!==id);
        if(input.pinned)state.pins.unshift(id);
      }
      if(['keep','resume','forget'].includes(action)){
        if(!canKeep||!isOperation(key))return deny();
        const prev=state.drafts.find(d=>d.id===id);
        if(input.revision!==(prev?.revision??null)||(!prev&&action!=='keep'))
          reject('aborted','다른 창에서 보관 조건이 바뀌었거나 만료되었습니다. 작업함을 다시 불러오세요.');
        if(action==='keep'){
          const entry=await validateConditions(src,key,input.values,false,input.stamp);
          const draft={id,revision:randomUUID(),updatedAt:now,expires:now+7*24*hour,...entry};
          state.drafts=[draft,...state.drafts.filter(d=>d.id!==id)];
        }else if(action==='forget'){
          state.drafts=state.drafts.filter(d=>d.id!==id);
        }else if(prev){
          const checked=await validateConditions(src,key,prev.values,true,prev.stamp);
          restored=checked.values;
          restoredStamp=checked.stamp;
        }
      }
    }
    if(action!=='list'||(prior&&(prior.scope!==scope||prior.drafts.length!==state.drafts.length)))tx.set(ref,state);
    return {
      items:ids.map(describes),canKeep,pins:state.pins,recent:state.recent,
      drafts:state.drafts.map(({id,revision,updatedAt,expires})=>({id,revision,updatedAt,expires})),
      ...(restored?{restored,restoredStamp}:{})
    };
  });
}

// An opaque action ID can select a card. No model-generated parameters or commands are executed.
export async function handleWorkHub(input:any,context:functions.https.CallableContext,
    generate?:Parameters<typeof planTurn>[3],clock?:()=>number) {
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(allowKeys,action)||
     Object.keys(input).some(k=>k!=='action'&&!allowKeys[action].includes(k)))return invalid();
  const session=await currentAgent(context);
  if(Object.hasOwn(pcKeys,action))return pcCommand(session.uid,input,context);
  if(Object.hasOwn(reportKeys,action))return reportCommand(session,input,clock);
  if(Object.hasOwn(agentKeys,action))return agentCommand(session,input,clock);
  if(Object.hasOwn(driveKeys,action))return driveCommand(session,input,clock);
  if(Object.hasOwn(menuKeys,action))return menuCommand(session,input,clock);
  if(action==='screenCheck'){
    requireFeature(session.actor,'workHub');
    requireFeature(session.actor,'screenCheck');
    return {allowed:true};
  }
  if(action==='personal'){
    const id=input.id;
    if(!isTask(id)||!isPersonal(id))return invalid();
    const db=admin.firestore();
    return db.runTransaction(async tx=>{
      const access=await available(new Source(db,tx),session);
      if(!access.ids.includes(id))return deny();
      return readPersonal(tx,db,session.uid,id,(clock||Date.now)());
    });
  }
  const memoryAction=['history','keepComparison','resumeChat','pauseChat','forgetChat','clearChats'].includes(action);
  if(memoryAction||action==='plan'||action==='plannedRead'||action==='delivery'||action==='transferReview'){
    const authorize=async (tx:FirebaseFirestore.Transaction)=>{
      const fresh=await currentAgent(context);
      const grant=await available(new Source(admin.firestore(),tx),fresh);
      return {ids:grant.ids,canKeep:grant.canKeep,scope:digest(JSON.stringify([grant.scope,fresh.actor.revision,fresh.actor.features])),
        canExport:fresh.actor.features.includes('export')};
    };
    if(memoryAction)return conversation(session.uid,input,authorize,clock);
    if(action==='plannedRead')return runPlannedRead(session.uid,input,authorize,clock,context);
    if(action==='transferReview')return prepareTransferReview(session.uid,input.token,authorize,clock);
    return action==='plan'?planTurn(session.uid,input,authorize,generate,clock,context):verifyDelivery(session.uid,input,authorize,clock);
  }
  if(action!=='suggest')return transact(session,input);
  const {items}=await transact(session,{action:'list'});
  const labels=Object.fromEntries(items.map(t=>[t.id,t.title+' · '+t.detail])) as Record<TaskId,string>;
  // A typed memo belongs in the local editor, never in a model routing request.
  const note=typeof input.question==='string' ? input.question.replace(/\s/g,'') : '';
  if(/청구팀/.test(note)&&/담당자|보완요청|회신|물어|두후보/.test(note)){
    need(items.some(task=>task.id==='A43'),'청구팀 확인 요청 권한과 가상 환경을 확인하세요.');
    return {id:'A43'};
  }
  if(/청구메모|대납출력부.*메모/.test(note)){
    const append=/추가|덧붙|이어/.test(note)||(/대납출력부/.test(note)&&!/수정|편집|변경/.test(note));
    const id=append?'A42':'A14';
    need(items.some(task=>task.id===id),'현재 청구메모 업무 권한과 실습 환경을 확인하세요.');
    return {id};
  }
  const choice=await chooseTask(input.question,items.map(t=>t.id),labels);
  const after=await transact(session,{action:'list'});
  need(after.items.some(task=>task.id===choice.kind),'현재 선택 가능한 업무를 다시 확인해 주세요.');
  return {id:choice.kind};
}

export const aiAgentWorkHub=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleWorkHub(input,context);}
    catch(e){
      if(e instanceof functions.https.HttpsError)throw e;
      functions.logger.error('agent-hub-failed');
      throw new functions.https.HttpsError('internal','작업함을 불러올 수 없습니다. 다시 시도해 주세요.');
    }
  }));
