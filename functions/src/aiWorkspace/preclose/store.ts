import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {resolvedRoleNames} from '../../teamExpenseRequests';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {isWorkspaceAdmin} from '../data';
import {directAccess} from '../office';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {Team} from '../routines/logic';
import {BILLING_COLLECTIONS,BillingOrigin} from '../reconciliation';
import {settlementDocumentId} from '../settlements';
import {compareTeam,Inputs} from './compare';
import {rule,Settings} from './calendar';

export const labName='preclose-v1';
export const bucket=(kind:'plans'|'receipts'|'previews'|'limits'|'documents')=>root().collection('preclose_'+kind);
export const deny=():never=>reject('permission-denied','가상 정산 점검 권한과 소속 회사를 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-preclose'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function eligible(uid:string,profile:any,menu:any,dev:boolean){
  // An agent position named DEV must never turn a team-only account into a payroll reviewer.
  const authority={...profile,position:undefined};
  return inLab()&&directAccess(authority,'finance')&&isWorkspaceAdmin(resolvedRoleNames(authority,menu))&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  if(!inLab())return deny();
  const {actor,profile,menu,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!workspaceRuntimeAllows(runtime,uid)||!eligible(uid,profile,menu,actor.dev))return deny();
  for(const feature of ['read','save','schedule','preclose'] as const)requireFeature(actor,feature);
  const db=admin.firestore(),company=await registrationCompany(db,tx);
  if(company.id!=='home')return deny();
  const found=await tx.get(db.collection('teams').where('companyId','==',company.id).limit(101));
  guard(found.size<=100,'전체 팀 범위를 확인하세요.');
  const teams:Team[]=found.docs.filter(d=>d.id!=='all'&&d.get('isActive')!==false&&!d.get('deletedAt')&&
    !['inactive','archived','종료','해체','폐쇄'].includes(d.get('status'))&&typeof d.get('name')==='string'&&d.get('name').trim())
    .map(d=>({id:d.id,name:d.get('name').trim()})).sort((a,b)=>a.id.localeCompare(b.id));
  if(!teams.length)return deny();
  const scope=hash([rule,uid,company,actor.position.id,actor.accessRevision,runtime.revision,teams,actor.features,
    profile.companyId,profile.teamId,profile.linkedCompanyIds,profile.linkedWorkerIds,resolvedRoleNames(profile,menu).sort()]);
  return {db,tx,uid,scope,company,teams,enabled:runtime.schedulerEnabled};
}
export type Owner=Awaited<ReturnType<typeof owner>>;

function decode(doc:FirebaseFirestore.DocumentSnapshot){
  if(!doc.exists||doc.get('companyId')!=='home'||doc.get('practice')!==labName)return null;
  try{
    const value=doc.get('data');
    const data=typeof value==='string'?JSON.parse(value):value;
    return data&&typeof data==='object'&&!Array.isArray(data)?data:null;
  }catch{return null;}
}
export async function read(a:Owner,month:string,teamId:string){
  const {tx,db,company}=a;
  const teams=a.teams.filter(t=>teamId==='all'||teamId===t.id);
  if(!teams.length)return deny();
  const members=new Set(a.teams.map(t=>t.id));
  const scoped=(doc:FirebaseFirestore.DocumentSnapshot)=>doc.get('practice')===labName&&doc.get('companyId')===company.id;
  const queries=[
    db.collection('daily_reports').where('date','>=',month+'-01').where('date','<=',month+'-31'),
    db.collection('monthly_payroll_settlements').where('yearMonth','==',month),
    bucket('documents').where('yearMonth','==',month),
    ...Object.values(BILLING_COLLECTIONS).map(k=>db.collection(k).where('yearMonth','==',month))
  ];
  const [configs,...lists]=await Promise.all([
    tx.getAll(db.doc('system_configs/team_settlement_support_rate_overrides_v1_'+month),
      ...teams.map(t=>db.doc('system_configs/'+settlementDocumentId(month,t.id)))),
    ...queries.map(q=>tx.get(q.limit(1001)).then(s=>{
      guard(s.size<=1000,'원장이 커서 전체 점검을 마치지 못했습니다.');
      return s.docs.filter(scoped);
    }))
  ]);
  const [daily,ledgers,receipts,...billing]=lists;
  const rates=decode(configs[0]);
  const inputs=teams.map((team,i):Inputs=>{
    const doc=decode(configs[i+1]);
    const reports=daily.filter(d=>members.has(d.get('responsibleTeamId')||d.get('teamId'))).map(d=>{
      const row=d.data();
      return {...row,id:d.id,workers:Array.isArray(row.workers)?row.workers.map((w:any)=>members.has(w?.teamId)?w:null):[]};
    });
    const bills=billing.flatMap((docs,n)=>docs.filter(d=>(d.get('team.id')||d.get('teamId')||d.get('assignedTeamId'))===team.id&&
        ['team','team_leader'].includes(d.get('issuedToType')))
      .map(d=>({origin:Object.keys(BILLING_COLLECTIONS)[n] as BillingOrigin,row:{...d.data(),id:d.id}})));
    return {team,month,doc:doc?.companyId&&doc.companyId!==company.id?null:doc,reports,
      rates:rates?.overrides||rates,bills,
      payroll:ledgers.filter(d=>d.get('teamId')===team.id).map(d=>d.data()),
      papers:receipts.filter(d=>d.get('teamId')===team.id).map(d=>d.data())};
  });
  const checked=inputs.map(compareTeam);
  // Only findings and counts leave this boundary. No payment snapshots, workers or document paths.
  const changed=checked.filter(t=>t.issues.length);
  const count=changed.reduce((n,t)=>n+t.issues.length,0);
  guard(count<=300&&Buffer.byteLength(JSON.stringify(changed))<90000,'점검 항목이 많습니다. 한 팀씩 선택하세요.');
  const versions=([...configs,...lists.flat()]).filter(d=>{
    if(!scoped(d))return false;
    if(teamId==='all'||d.ref.parent.id==='system_configs')return true;
    if(d.ref.parent.id==='daily_reports')return (d.get('responsibleTeamId')||d.get('teamId'))===teamId||
      (Array.isArray(d.get('workers'))&&d.get('workers').some((w:any)=>w?.teamId===teamId));
    return (d.get('team.id')||d.get('teamId')||d.get('assignedTeamId'))===teamId;
  }).map(d=>[d.ref.path,d.updateTime?.seconds,d.updateTime?.nanoseconds]).sort();
  return {month,teamId,stamp:hash([rule,month,teamId,checked,versions]),changed,count,total:checked.length,
    confirmed:checked.filter(t=>t.state==='confirmed').length,drafts:checked.filter(t=>t.state==='draft').length,
    available:inputs.some(i=>i.doc!==null),label:teamId==='all'?'전체 팀':teams[0].name};
}
export type Evidence=Awaited<ReturnType<typeof read>>;
export function report(a:Owner,c:Settings,view:Evidence,at:number){
  return {...view,id:hash([a.scope,view.stamp,c.mode]),at,mode:c.mode};
}
