import * as admin from 'firebase-admin';
import {isPreviewIdentity} from '../../devPreviewPolicy';
import {registrationCompany} from '../../teamWorkerRequests';
import {resolvedRoleNames} from '../../teamExpenseRequests';
import {isWorkspaceAdmin} from '../data';
import {digest,reject} from '../intakeFields';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {clean,Conditions,describeRows,readBoard,ruleVersion,Team} from './logic';

type Tx=FirebaseFirestore.Transaction;
export const root=()=>admin.firestore().doc('server_settings/ai_workspace');
export const store=(name:'plans'|'results'|'reviews'|'limits')=>root().collection('daily_routine_'+name);
export const hash=(value:unknown)=>digest(JSON.stringify(value));
export const deny=():never=>reject('permission-denied','반복 업무 권한과 소속, 가상 계정을 확인해 주세요.');
export const guard=(ok:unknown,reason:string)=>{if(!ok)reject('failed-precondition',reason);};
export function inLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-routines'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(x=>/^127\.0\.0\.1:\d+$/.test(x||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export const eligible=(profile:any,menu:any)=>inLab()&&isWorkspaceAdmin(resolvedRoleNames(profile,menu));
export async function owner(tx:Tx,uid:string){
  if(!inLab())return deny();
  const {actor,profile,menu,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!eligible(profile,menu)||!workspaceRuntimeAllows(runtime,uid)||profile.deletedAt||
    profile.isActive===false||profile.retiredAt||profile.resignedAt)return deny();
  for(const f of ['read','notice','save','schedule','dailyRoutine'] as const)requireFeature(actor,f);
  const db=admin.firestore(),company=await registrationCompany(db,tx);
  if(profile.companyId&&profile.companyId!==company.id)return deny();
  const rows=await tx.get(db.collection('teams').where('companyId','==',company.id).limit(501));
  guard(rows.size<=500,'소속팀 범위를 확인해 주세요.');
  const teams:Team[]=rows.docs.filter(t=>t.get('isActive')!==false&&!t.get('deletedAt')&&
    !['inactive','archived','종료','폐쇄','해체'].includes(t.get('status'))&&clean(t.get('name'))&&t.id!=='all')
    .map(t=>({id:t.id,name:clean(t.get('name'))})).sort((a,b)=>a.id.localeCompare(b.id));
  if(!teams.length)return deny();
  const scope=hash([ruleVersion,uid,actor.position.id,actor.accessRevision,runtime.revision,company,teams,
    profile.companyId,profile.linkedCompanyIds,profile.teamId,profile.linkedWorkerIds,resolvedRoleNames(profile,menu).sort()]);
  return {uid,scope,company,teams,tx,enabled:runtime.schedulerEnabled};
}
export type Owner=Awaited<ReturnType<typeof owner>>;
export async function accountActive(uid:string){
  const u=await admin.auth().getUser(uid);
  if(u.disabled||isPreviewIdentity(uid,u.customClaims||{}))deny();
}

export async function readDaily(a:Owner,c:Conditions,date:string){
  const db=admin.firestore();
  const snap=await a.tx.get(db.doc('schedule_confirmation_boards/'+date));
  const board=snap.data();
  const rows=readBoard(board?.assignments);
  if(!rows||board?.date!==date||board.status!=='confirmed'||board.deletedAt||
      board.companyId&&board.companyId!==a.company.id){
    return {date,available:false,reason:'확정 배정표 확인 필요',stamp:hash([date,'absent']),summary:null};
  }
  guard(rows.length<=5000,'배정표가 커서 전체 대조를 완료할 수 없습니다.');
  const reports=await a.tx.get(db.collection('daily_reports').where('date','==',date)
    .select('teamId','siteId','responsibleTeamId','companyId','status','deletedAt').limit(5001));
  guard(reports.size<=5000,'일보가 많아 전체 대조를 완료할 수 없습니다.');
  const summary=describeRows(rows,reports.docs.map(d=>d.data()),a.teams,a.company.id,c.teamId);
  const missing=summary.missing;
  guard(summary.count<=120&&Buffer.byteLength(JSON.stringify(summary))<=24000,'대조할 항목이 많습니다. 신청팀을 좁혀 주세요.');
  const reason=!summary.checked?'비교할 배정 없음':summary.excluded.uncertain?'현장 식별 확인 필요':'';
  // Re-evaluate changes only in the selected team's effective data. Never react to our own writes.
  return {date,available:true,reason,stamp:hash([date,summary,rows.filter(r=>r&&
    (c.teamId==='all'||r.teamId===c.teamId)&&(!r.companyId||r.companyId===a.company.id)&&a.teams.some(t=>t.id===r.teamId))
    .map(r=>[r.siteId,r.teamId,r.status,r.offDuty,r.deletedAt]).sort()]),summary:{...summary,missing}};
}
export type Evidence=Awaited<ReturnType<typeof readDaily>>;
export function snapshot(a:Owner,c:Conditions,data:Evidence,at:number){
  const resultId=hash([a.scope,c.teamId,c.draft,data.date,data.stamp]);
  const messages=c.draft?(data.summary?.missing||[]).map(g=>({
    id:hash([resultId,g.id]),team:g.team,teamId:g.id,
    text:g.team+' 안녕하세요. '+data.date+' '+g.sites.map(s=>s.name).join(', ')+
      ' 일보가 확인되지 않습니다. 작성 여부를 확인해 주시고 미제출 시 등록 부탁드립니다.'
  })):[];
  return {...data,id:resultId,at,teamId:c.teamId,team:c.teamId==='all'?'전체 팀':a.teams.find(t=>t.id===c.teamId)!.name,
    messages,attention:!!data.summary?.count,draft:c.draft};
}
