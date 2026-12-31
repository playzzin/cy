import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {currentAgent,readAgentPosition,requireFeature} from '../positionPolicy';
import {requireWorkspaceRuntime} from '../runtime';
import {digest,reject} from '../intakeFields';
import {directAccess} from '../office';
import {Data, object, Row, Source, text} from '../operations/common';
import {bankCheck,bankLedgers} from './bank';
import {pendingRequests} from './accounts';
import {invoiceCheck,invoiceChoices} from './invoices';
import {composeDraft,messageReview,recipients} from './messages';

const kinds=['bankCheck','accountReview','invoiceCheck','messageDraft'] as const;
type Kind=typeof kinds[number];
function isKind(k:unknown):k is Kind{return typeof k==='string'&&kinds.some(i=>i===k);}
const forbidden=():never=>reject('permission-denied','원본 화면과 직책 권한을 확인해 주세요.');
export function reviewAccess(kind:Kind,profile:FirebaseFirestore.DocumentData){
  if(kind==='accountReview')return true; // listTeamAccountRequests checks both the worker link and current team role.
  if(kind!=='messageDraft')return directAccess(profile,'finance');
  const roles=[profile.role,profile.position,profile.systemRole,profile.accountType,profile.roles,profile.additionalPositions].flat()
    .map(v=>text(v).toLowerCase().replace(/^pos_/,'').replace(/[\s_-]/g,''));
  return directAccess(profile,'office') && (!roles.some(v=>['팀장','반장','teamlead','teamleader','foreman','mhoudnsutnunopenvfol'].includes(v))||
    roles.some(v=>['admin','administrator','superadmin','owner','dev','developer','systemadmin','관리자','개발','개발자','시스템관리자','사장','실장'].includes(v)));
}
export async function handleReviews(input:any,context:functions.https.CallableContext){
  const {kind,action}=input||{};
  if(!isKind(kind)||!['options','check','verify','draft'].includes(action)||
    (action==='draft'&&kind!=='messageDraft')||(action==='options'&&kind==='accountReview'))
    reject('invalid-argument','이 도구는 사전 점검과 초안 준비만 지원합니다.');
  const {uid,actor,runtime}=await currentAgent(context);
  requireFeature(actor,kind);
  const d:Data=object(input.data);
  const db=admin.firestore();
  const guarded=async<T>(fn:(src:Source,user:Row)=>Promise<T>)=>db.runTransaction(async tx=>{
    const fresh=await readAgentPosition(uid,tx);
    if(!fresh.actor||!fresh.profile||fresh.actor.position.id!==actor.position.id||fresh.actor.accessRevision!==actor.accessRevision||
        !reviewAccess(kind,fresh.profile))return forbidden();
    requireFeature(fresh.actor,'read');requireFeature(fresh.actor,kind);
    await requireWorkspaceRuntime(uid,false,tx,runtime.revision);
    return fn(new Source(db,tx),{...fresh.profile,id:uid});
  });
  if(action==='draft'){
    await guarded(async()=>true);
    const content=await composeDraft(d);
    return guarded(async()=>content);
  }
  if(action==='options'){
    if(kind==='bankCheck')return guarded(async src=>({choices:await bankLedgers(src,d)}));
    if(kind==='invoiceCheck')return guarded(async src=>({choices:await invoiceChoices(src,d)}));
    return guarded((src,user)=>recipients(src,user));
  }
  return guarded(async(src,user)=>{
    const result=kind==='bankCheck'?await bankCheck(src,d):kind==='accountReview'?await pendingRequests(src,uid,d):
      kind==='invoiceCheck'?await invoiceCheck(src,d):await messageReview(src,d,user);
    // Bind a read-only handoff to the reviewed input, caller and freshly computed result.
    const proof=digest(JSON.stringify([uid,actor.position.id,actor.accessRevision,runtime.revision,kind,
      Object.keys(d).sort().map(k=>[k,d[k]]),result]));
    if(action==='verify'&&(!text(input.proof)||input.proof!==proof))reject('aborted','검토한 내용이나 원장이 바뀌었습니다. 다시 확인해 주세요.');
    return {...result,proof};
  });
}
export const aiAgentReviews=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
 .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
  try{return await handleReviews(input,context);}
  catch(e){
    if(e instanceof functions.https.HttpsError)throw e;
    functions.logger.error('agent-review-failed');
    throw new functions.https.HttpsError('internal','원본 정보를 확인할 수 없습니다. 잠시 후 다시 시도해 주세요.');
  }
 }));
