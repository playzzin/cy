import * as admin from 'firebase-admin';
import {Timestamp} from 'firebase-admin/firestore';
import {registrationCompany} from '../../teamWorkerRequests';
import {editById} from '../../dailyReportEditor';
import {targetedChange,targetVersion,validReportDate} from '../../dailyReportMutations';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {originalAccess} from '../operations';
import {Source} from '../operations/common';
import {editableReport} from '../operations/schedule';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {invalid} from '../routines/logic';
import {buildEdit,categories,cleanEdits,Report,Row,validDay} from './logic';

export const practice='daily-correction-v1';
export const deny=():never=>reject('permission-denied','가상 일보 정정 권한과 소속을 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['cy-erp-staging-9c1e4','demo-cy-agent-daily-correction'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
// Namespace the editor, associated counters, messages, locks and logs together. A caller cannot pick the root.
export function lab(){
  if(!inLab())return deny();
  const ref=root().collection('daily_correction_labs').doc(practice);
  return {collection:(path:string)=>ref.collection(path),doc:(path:string)=>admin.firestore().doc(ref.path+'/'+path)};
}
export function eligible(uid:string,profile:any,dev:boolean){
  return inLab()&&originalAccess('dailyEdit',{...profile,position:undefined})&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  if(!inLab())return deny();
  const {actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!workspaceRuntimeAllows(runtime,uid)||!eligible(uid,profile,actor.dev))return deny();
  for(const k of ['read','save','dailyEdit','dailyCorrection'] as const)requireFeature(actor,k);
  const company=await registrationCompany(admin.firestore(),tx);
  if(company.id!=='home')return deny();
  const db=lab();
  const scope=hash([practice,uid,company,runtime.revision,actor.position.id,actor.accessRevision,actor.revision,
    actor.features,profile.companyId,profile.teamId,profile.linkedCompanyIds,profile.linkedWorkerIds,profile.role,
    profile.roles,profile.systemRole,profile.additionalPositions]);
  return {tx,uid,db,scope,actor:{uid,name:'가상 일보 담당자',email:null}};
}
export type Owner=Awaited<ReturnType<typeof owner>>;
export const reportId=(v:unknown)=>typeof v==='string'&&/^DC-R\d{2}$/.test(v)?v:invalid('가상 일보를 선택해 주세요.');
const key=(v:unknown)=>typeof v==='string'&&/^DC-[A-Z]\d{2}$/.test(v)?v:deny();
export const scoped=(r?:FirebaseFirestore.DocumentData)=>r?.practice===practice&&r.companyId==='home'&&!r.deletedAt;
const cents=(value:number)=>Math.round(value*100);
const amount=(v:number,p:number)=>cents(v)*p/100;

export async function inspect(a:Owner,id:string){
  const {tx,db}=a;
  const result=await editById(db,tx,{action:'inspect',ids:[reportId(id)]},a.actor,Timestamp.now());
  const record=result.records?.[0];
  const data:FirebaseFirestore.DocumentData|null=record?.report??null;
  if(!record?.version||!data||!scoped(data)||!validReportDate(data.date)||!Array.isArray(data.workers)||
     !data.workers.length||data.workers.length>100||data.partnerId||data.constructorCompanyId)return deny();
  const workers:FirebaseFirestore.DocumentData[]=data.workers;
  const teamIds=[...new Set([key(data.teamId),...workers.map(w=>key(w.teamId||data.teamId)),
    ...(data.responsibleTeamId?[key(data.responsibleTeamId)]:[])])];
  const month=data.date.slice(0,7);
  const workerIds=workers.map(w=>key(w.workerId));
  const refs=['companies/home','sites/'+key(data.siteId),...teamIds.map(t=>'teams/'+t),...new Set(workerIds.map(w=>'workers/'+w))];
  const [masters,locks,paid,messages]=await Promise.all([
    tx.getAll(...refs.map(path=>db.doc(path))),
    tx.getAll(...teamIds.map(t=>db.doc('system_configs/team_settlement_'+month+'__'+t))),
    tx.get(db.collection('monthly_payroll_settlements').where('yearMonth','==',month).limit(101)),
    tx.get(db.doc('erp_message_settings/daily_report'))
  ]);
  if(masters.some(d=>!scoped(d.data())||d.get('isActive')===false)||messages.get('enabled'))return deny();
  guard(paid.size<=100,'급여 마감 범위를 확인하세요.');
  const runs=paid.docs.filter(d=>teamIds.includes(d.get('teamId')));
  const names=new Map(masters.map(d=>[d.id,d.get('name')]));
  const rows:Row[]=workers.map((w,index)=>({
    index,workerId:w.workerId,name:w.name,team:names.get(w.teamId||data.teamId),manDay:w.manDay,unitPrice:w.unitPrice
  }));
  if(rows.some(w=>!w.name||!w.team||w.name!==names.get(w.workerId))||data.siteName!==names.get(data.siteId)||
    data.teamName!==names.get(data.teamId))return deny();
  const versions=[...masters,...locks,...runs,messages].map(d=>[d.ref.path,targetVersion(d)]);
  const version=hash([a.scope,record.version,id,versions]);
  let blocked='';
  const inconsistent=rows.some(w=>!validDay(w.manDay)||!Number.isSafeInteger(w.unitPrice)||w.unitPrice<0||
    !Number.isSafeInteger(amount(w.manDay,w.unitPrice))||
    (workers[w.index].amount!==undefined&&workers[w.index].amount!==amount(w.manDay,w.unitPrice)));
  if(data.status!=='draft'||data.isConfirmed||data.approvedAt||data.isDeleted||data.locked||data.isLocked||
    data.closedAt||data.isClosed||data.confirmedAt)blocked='확정·마감된 일보는 정정할 수 없습니다.';
  else if(inconsistent||!Number.isSafeInteger(data.totalAmount)||!Number.isFinite(data.totalManDay)||
    rows.reduce((n,w)=>n+cents(w.manDay),0)!==cents(data.totalManDay)||
    rows.reduce((n,w)=>n+amount(w.manDay,w.unitPrice),0)!==data.totalAmount)blocked='기존 단가·공수와 합계를 먼저 확인하세요.';
  else if(runs.some(r=>!scoped(r.data())||r.get('runStatus')!=='draft'))blocked='검토·확정된 급여 또는 미확인 급여가 있습니다.';
  else if(locks.some((l,i)=>{
    if(!l.exists)return false;
    try{
      const raw=l.get('data'),info=typeof raw==='string'?JSON.parse(raw):raw;
      return !scoped(l.data())||!info||info.yearMonth!==month||info.teamId!==teamIds[i]||info.confirmedAt||info.isConfirmed||
        info.locked||info.isLocked||info.closedAt||info.isClosed||info.status&&info.status!=='draft';
    }catch{return true;}
  }))blocked='해당 월의 팀 정산이 마감되었거나 확인이 필요합니다.';
  const report:Report={id,date:data.date,team:data.teamName,site:data.siteName,version,blocked,rows:blocked?[]:rows,
    days:inconsistent?0:cents(data.totalManDay)/100,amount:inconsistent?0:data.totalAmount};
  return {report,version:record.version,counters:masters};
}

export async function propose(a:Owner,id:string,version:unknown,edits:unknown,undo:boolean){
  const state=await inspect(a,id);
  const {report}=state;
  guard(!report.blocked,report.blocked);
  if(report.version!==version)return reject('aborted','다른 화면에서 일보 또는 누계가 바뀌었습니다. 다시 조회하세요.');
  // Apply every existing A22 restriction before using the same indexed mutation that the editor commits.
  const checked=await editableReport(new Source(a.db,a.tx),id);
  guard(checked.version===state.version,'원본을 다시 조회하세요.');
  const changes=cleanEdits(edits,report.rows);
  const edit=buildEdit(report,changes,state.version);
  const after=targetedChange(checked.doc,edit,Timestamp.now(),'hundredths')?.after?.data;
  if(!after)return invalid('변경할 공수를 확인하세요.');
  const delta=changes.reduce((s,c)=>s+c.difference,0);
  const days=changes.reduce((s,c)=>s+cents(c.manDay)-cents(c.before),0);
  guard(Number.isSafeInteger(after.totalAmount)&&report.amount+delta===after.totalAmount&&cents(report.days)+days===cents(after.totalManDay),
    '변경 전후 합계가 맞지 않습니다.');
  const summary={id,date:report.date,site:report.site,team:report.team,undo,changes,beforeDays:report.days,beforeAmount:report.amount,
    afterDays:cents(after.totalManDay)/100,afterAmount:report.amount+delta,checks:categories(report.rows,changes,undo)};
  const totals=state.counters.flatMap(d=>{
    const value=d.get('totalManDay');
    const diff=d.ref.parent.id==='workers'?changes.filter(c=>c.workerId===d.id).reduce((n,c)=>n+cents(c.manDay)-cents(c.before),0):
      d.ref.parent.id==='teams'&&d.id!==checked.report.teamId?0:days;
    guard(Number.isFinite(value)&&cents(value)+diff>=0,'기존 공수 누계를 확인하세요.');
    const result=[{id:d.id,field:'totalManDay',expected:cents(value)+diff}];
    if(d.ref.parent.id==='companies'){
      const client=d.get('clientTotalManDay');
      guard(Number.isFinite(client)&&cents(client)+days>=0,'기존 발주사 공수 누계를 확인하세요.');
      result.push({id:d.id,field:'clientTotalManDay',expected:cents(client)+days});
    }
    return result;
  });
  return {summary,edit,totals};
}
