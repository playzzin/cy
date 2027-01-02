import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {originalAccess} from '../operations';
import {directAccess} from '../office';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {Asset,catalog,Context,key,order,practice,validDate} from './model';

export const deny=():never=>reject('permission-denied','가상 청구팀 변경 권한과 소속을 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['demo-cy-agent-chat','cy-erp-staging-9c1e4','demo-cy-agent-billing-transfer','demo-cy-agent-billing-consult'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function lab(){
  if(!inLab())return deny();
  return root().collection('billing_transfer_labs').doc(practice);
}
export function eligible(uid:string,profile:any,dev:boolean){
  const authority={...profile,position:undefined};
  return inLab()&&originalAccess('lodging',authority)&&directAccess(authority,'finance')&&originalAccess('cardCheck',profile)&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export const scoped=(r?:FirebaseFirestore.DocumentData)=>r?.practice===practice&&r.companyId==='home'&&!r.deletedAt&&r.isActive!==false;
const version=(d:FirebaseFirestore.DocumentSnapshot)=>[d.ref.path,d.updateTime?.seconds,d.updateTime?.nanoseconds];
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  if(!inLab())return deny();
  const {actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!eligible(uid,profile,actor.dev)||!workspaceRuntimeAllows(runtime,uid))return deny();
  for(const k of ['read','save','lodging','cardCheck','billingTransfer'] as const)requireFeature(actor,k);
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return deny();
  const db=lab();
  const [docs,settlements]=await Promise.all([tx.getAll(...order.map(id=>db.collection('teams').doc(id))),
    tx.get(db.collection('system_configs').limit(32))]);
  if(settlements.size>=32)return deny();
  const teams=docs.map(d=>{
    if(!scoped(d.data())||!d.get('name')||d.get('status')!=='active')return deny();
    return {id:d.id,name:String(d.get('name'))};
  });
  if(new Set(teams.map(t=>t.name)).size!==teams.length)return deny();
  const closed=new Set<string>();
  for(const d of settlements.docs){
    const item=d.get('data');
    if(!scoped(d.data())||!item||!order.includes(item.teamId)||!validDate(item.yearMonth+'-01')||
      d.id!=='team_settlement_'+item.yearMonth+'__'+item.teamId)return deny();
    if(item.confirmedAt||item.closedAt||item.isClosed||item.isConfirmed||item.locked||item.isLocked||item.status!=='draft')
      closed.add(key(item.yearMonth,item.teamId));
  }
  const scope=hash([practice,uid,company,runtime.revision,actor.position.id,actor.revision,actor.accessRevision,actor.features,
    profile.companyId,profile.role,profile.roles,profile.teamId,profile.systemRole,profile.additionalPositions,profile.linkedCompanyIds]);
  const ctx:Context={teams,closed};
  const records=[...docs.map(version),...settlements.docs.map(version)];
  const stamp=hash([scope,...records]);
  return {uid,tx,ctx,db,scope,stamp,records,canConsult:actor.features.includes('billingConsult')};
}
export type Owner=Awaited<ReturnType<typeof owner>>;
// Each resource is an isolated projection of its billing history, source evidence and grouped invoices.
// Never infer a document path from command text or write back to live ERP collections.
export function refFor(id:string){
  const asset=catalog.find(a=>a.id===id);
  if(!asset)return deny();
  return lab().collection({room:'accommodations',vehicle:'vehicles',card:'cards'}[asset.kind]).doc(asset.id);
}
export async function read(a:Owner,ids:string[]){
  const docs=await a.tx.getAll(...ids.map(refFor));
  const assets=docs.map(d=>{
    const asset=d.data(),info=catalog.find(v=>v.id===d.id);
    if(!scoped(asset)||!info||asset?.id!==d.id||asset.kind!==info.kind||asset.name!==info.name)return deny();
    guard(Array.isArray(asset.sources)&&Array.isArray(asset.history)&&Array.isArray(asset.bills),'원장과 적용 이력을 확인하세요.');
    const {sources,history,bills}=asset;
    return {...info,sources,history,bills} as Asset;
  });
  return {assets,stamp:a.stamp,version:hash([a.stamp,...docs.map(version)]),
    evidence:hash([...a.records,...docs.map(version)])};
}
