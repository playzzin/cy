import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {resolvedRoleNames} from '../../teamExpenseRequests';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {isWorkspaceAdmin} from '../data';
import {originalAccess} from '../operations';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {Team} from '../routines/logic';
import {Book,compare,validate} from './logic';
const rule=1;
export const labName='payrollClose-v1';
export const bucket=(kind:'reviews'|'limits'|'documents')=>root().collection('payrollClose_'+kind);
export const deny=():never=>reject('permission-denied','가상 급여 마감 점검 권한과 소속 회사를 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-payroll-close'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function eligible(uid:string,profile:any,menu:any,dev:boolean){
  // An agent position named DEV must never turn a team-only account into a payroll reviewer.
  const authority={...profile,position:undefined};
  return inLab()&&originalAccess('wageSource',authority)&&originalAccess('declaration',authority)&&isWorkspaceAdmin(resolvedRoleNames(authority,menu))&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  if(!inLab())return deny();
  const {actor,profile,menu,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!workspaceRuntimeAllows(runtime,uid)||!eligible(uid,profile,menu,actor.dev))return deny();
  for(const feature of ['read','wageSource','declaration','payrollClose'] as const)requireFeature(actor,feature);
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
  return {db,tx,uid,scope,company,teams,canSave:actor.features.includes('save')};
}
export type Owner=Awaited<ReturnType<typeof owner>>;

type Row=FirebaseFirestore.DocumentData;
export async function read(a:Owner,rawMonth:unknown,rawTeam:unknown){
  const {month,teamId}=validate(rawMonth,rawTeam,a.teams);
  const {db,tx}=a;
  const teams=new Map(a.teams.filter(t=>teamId==='all'||teamId===t.id).map(t=>[t.id,t]));
  const active=new Set(a.teams.map(t=>t.id));
  const sources=['daily_reports','monthly_payroll_settlements','advance_payments','workers','freelancerPayments'].map(k=>db.collection(k));
  // All six reads use the same Firestore transaction snapshot. This lab never falls back to real ledgers.
  const lists=await Promise.all([...sources,bucket('documents')].map(async collection=>{
    const found=await tx.get(collection.where('practice','==',labName).limit(1001));
    guard(found.size<=1000,'가상 원장 조회 한도를 넘었습니다. 전체 자료를 확인하세요.');
    return found.docs.filter(d=>d.get('companyId')===a.company.id&&!d.get('deletedAt')&&d.get('isActive')!==false);
  }));
  const [daily,payroll,advances,workers,manual,papers]=lists;
  const profiles=new Map(workers.map(d=>[d.id,d]));
  const versions=new Map<string,[number,number]>();
  const include=(doc:FirebaseFirestore.QueryDocumentSnapshot)=>{
    versions.set(doc.ref.path,[doc.updateTime.seconds,doc.updateTime.nanoseconds]);
  };
  const books=new Map<string,Book>();
  function get(t:string,w:string,doc:FirebaseFirestore.QueryDocumentSnapshot){
    const team=teams.get(t);
    if(!team)return undefined;
    include(doc);
    guard(typeof w==='string'&&w.trim(),'작업자 ID가 없는 원장입니다. 원본을 먼저 확인하세요.');
    const key=JSON.stringify([t,w]);
    if(!books.has(key)){
      const worker=profiles.get(w);
      if(worker)include(worker);
      books.set(key,{month,team,workerId:w,worker:worker?{...worker.data(),id:w}:undefined,
        wages:[],days:[],advances:[],manual:[],papers:[]});
    }
    return books.get(key)!;
  }
  const valid=(r:Row)=>r&&!r.deletedAt&&(!r.companyId||r.companyId===a.company.id);
  for(const d of daily){
    const doc=d.data();
    if(doc.status!=='confirmed'||!active.has(doc.teamId)||!String(doc.date).startsWith(month+'-'))continue;
    const date=new Date(doc.date);
    guard(Number.isFinite(+date)&&date.toISOString().slice(0,10)===doc.date&&Array.isArray(doc.workers),'확정 일보의 날짜와 내역을 확인하세요.');
    doc.workers.forEach((r:Row,i:number)=>{
      if(valid(r)&&r.manDay!==0)get(r.teamId||doc.teamId,r.workerId,d)?.days.push({...r,id:d.id,index:i+1,date:doc.date});
    });
  }
  for(const d of payroll){
    const doc=d.data();
    if(doc.yearMonth!==month||!teams.has(doc.teamId)||['cancelled','canceled','void'].includes(doc.runStatus))continue;
    guard(Array.isArray(doc.rows),'급여 원장 상세를 확인하세요.');
    doc.rows.forEach((r:Row,i:number)=>{
      if(!valid(r))return;
      guard((!r.yearMonth||r.yearMonth===month)&&(!r.teamId||r.teamId===doc.teamId),'급여 원장의 귀속월과 팀이 일치하지 않습니다.');
      get(doc.teamId,r.workerId,d)?.wages.push({...r,id:d.id,index:i+1,runStatus:doc.runStatus});
    });
  }
  for(const d of advances)if(d.get('yearMonth')===month)
    get(d.get('teamId'),d.get('workerId'),d)?.advances.push({...d.data(),id:d.id});
  for(const d of papers)if(d.get('yearMonth')===month)
    get(d.get('teamId'),d.get('workerId'),d)?.papers.push({...d.data(),id:d.id});
  for(const d of manual)if(d.get('isManualTaxOverride')===true&&+d.get('year')===+month.slice(0,4)&&+d.get('month')===+month.slice(5))
    get(d.get('teamId'),d.get('freelancerId'),d)?.manual.push({...d.data(),id:d.id});

  const checked=[...books.values()].map(book=>({...compare(book),workerId:book.workerId,team:book.team}));
  const issues=checked.flatMap(c=>c.issues);
  guard(issues.length<=300&&Buffer.byteLength(JSON.stringify(issues))<=350000,'건수가 많습니다. 한 팀씩 점검하세요.');
  const findings=issues.map(({lines,...f})=>f);
  const people=new Set(checked.map(c=>c.workerId)).size;
  const byTeam=[...teams.values()].map(team=>{
    const rows=checked.filter(c=>c.team.id===team.id);
    return {...team,people:rows.length,affected:rows.filter(c=>c.issues.length).length,count:rows.reduce((n,c)=>n+c.issues.length,0)};
  }).filter(t=>t.people>0);
  const view={month,teamId,label:teamId==='all'?'전체 팀':teams.get(teamId)!.name,people,
    affected:new Set(checked.filter(c=>c.issues.length).map(c=>c.workerId)).size,held:checked.filter(c=>c.held).length,
    byTeam,findings};
  return {view,issues,stamp:hash([rule,a.scope,view,[...versions].sort()])};
}
