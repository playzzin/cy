import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {directAccess} from '../office';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {limit,Memo,practice,Target,teams} from './model';

export const deny=():never=>reject('permission-denied','가상 청구메모 사용 권한과 소속을 다시 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-statement-memo'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function lab(){
  if(!inLab())return deny();
  return root().collection('statement_memo_labs').doc(practice);
}
export function eligible(uid:string,profile:any,dev:boolean){
  return inLab()&&directAccess({...profile,position:undefined},'finance')&&!profile.disabled&&!profile.deletedAt&&
    !profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  const db=lab();
  const {actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!eligible(uid,profile,actor.dev)||!workspaceRuntimeAllows(runtime,uid))return deny();
  for(const f of ['read','save','memo','statementMemo'] as const)requireFeature(actor,f);
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return deny();
  const docs=await tx.getAll(...teams.map(t=>db.collection('teams').doc(t.id)));
  if(docs.some((d,i)=>d.get('practice')!==practice||d.get('companyId')!==company.id||d.get('name')!==teams[i].name||
    d.get('status')!=='active'||d.get('isActive')===false||d.get('deletedAt')))return deny();
  const scope=hash([practice,uid,company,actor.position.id,actor.revision,actor.accessRevision,actor.features,runtime.revision,
    profile.companyId,profile.role,profile.roles,profile.teamId,profile.systemRole,profile.additionalPositions,profile.linkedCompanyIds,
    docs.map(d=>[d.id,d.updateTime!.seconds,d.updateTime!.nanoseconds])]);
  return {tx,uid,db,scope};
}
export type Owner=Awaited<ReturnType<typeof owner>>;
export function memoRef(a:Owner,t:Target){
  return a.db.collection('daily_advance_statement_memos').doc(t.month).collection('teams').doc(encodeURIComponent(t.teamKey));
}
export async function read(a:Owner,t:Target):Promise<Memo>{
  const d=await a.tx.get(memoRef(a,t));
  if(!d.exists)return {status:'missing'};
  const memo=d.get('memo');
  guard(typeof memo==='string'&&memo.length<=limit&&!!d.updateTime,'청구메모 원본 형식이 올바르지 않아 추가할 수 없습니다.');
  // Detect an intervening edit even if the user restored the old text.
  const revision=d.updateTime!.seconds+':'+d.updateTime!.nanoseconds;
  return memo.trim()?{status:'present',revision,memo}:{status:'empty',revision};
}
export const bucket=(a:Owner,t:Target)=>hash([a.scope,t.month,t.teamKey]);
export const requests=(a:Owner)=>a.db.collection('requests');
export async function current(a:Owner,t:Target){
  const [value,history]=await Promise.all([read(a,t),
    a.tx.get(requests(a).where('bucket','==',bucket(a,t)).where('status','==','saved').orderBy('savedAt','desc').limit(5))]);
  return {...t,scope:a.scope,value,history:history.docs.map(d=>({id:d.id,at:d.get('savedAt').toMillis(),length:d.get('added')}))};
}
