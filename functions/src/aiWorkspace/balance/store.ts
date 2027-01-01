import * as admin from 'firebase-admin';
import {registrationCompany} from '../../teamWorkerRequests';
import {readAgentPosition,requireFeature} from '../positionPolicy';
import {workspaceRuntimeAllows} from '../runtime';
import {directAccess} from '../office';
import {reject} from '../intakeFields';
import {guard,hash,root} from '../routines/storage';
import {koreaDay} from '../routines/logic';
import {balanceVector,compare,Config,Entry,Event,Partner,Point,rule,validDate} from './logic';

export const lab='balance-v1',ledger='sales_purchase_workbook_entries',journal='workbook_ledger_logs';
export const bucket=(name:'sources'|'plans'|'reviews'|'reports'|'limits')=>root().collection('balance_'+name);
export const deny=():never=>reject('permission-denied','미수금 점검 권한과 소속 사업자를 확인하세요.');
export function inLab(){
  const env=process.env;
  return ['demo-cy-agent-chat','cy-erp-staging-9c1e4','demo-cy-agent-balance'].includes(env.GCLOUD_PROJECT||'')&&
    [env.FIREBASE_AUTH_EMULATOR_HOST,env.FIRESTORE_EMULATOR_HOST].every(h=>/^127\.0\.0\.1:\d+$/.test(h||''))&&
    (!admin.app().options.projectId||admin.app().options.projectId===env.GCLOUD_PROJECT);
}
export function eligible(uid:string,profile:any,dev:boolean){
  return inLab()&&directAccess({...profile,position:undefined},'finance')&&
    !profile.disabled&&!profile.deletedAt&&!profile.retiredAt&&!profile.resignedAt&&profile.isActive!==false&&
    (profile.companyId==='home'||(!profile.companyId&&dev&&uid==='cy-agent-demo-dev'));
}
const scoped=(d:any)=>d?.companyId==='home'&&d?.practice===lab&&d?.tenantKey==='cheongyeon';
const key=(v:unknown):v is string=>typeof v==='string'&&/^BW-[a-zA-Z0-9-]{1,48}$/.test(v);
export async function owner(tx:FirebaseFirestore.Transaction,uid:string){
  if(!inLab())return deny();
  const {actor,profile,runtime}=await readAgentPosition(uid,tx);
  if(!actor||!profile||!workspaceRuntimeAllows(runtime,uid)||!eligible(uid,profile,actor.dev))return deny();
  for(const feature of ['read','save','schedule','receivable','balanceWatch'] as const)requireFeature(actor,feature);
  const db=admin.firestore(),company=await registrationCompany(db,tx);
  if(company.id!=='home')return deny();
  const data=(await tx.get(bucket('sources').doc('catalog'))).data();
  if(!scoped(data))return deny();
  const dates:string[]=data.dates,partners:Partner[]=data.partners;
  guard(Array.isArray(dates)&&dates.length&&dates.every(validDate)&&Array.isArray(partners)&&partners.length<=100&&
    partners.every(p=>key(p.id)&&typeof p.name==='string'&&p.name.length<=60)&&new Set(partners.map(p=>p.id)).size===partners.length,
    '가상 거래처와 저장본 정보를 확인하세요.');
  const choices={dates,partners:partners.map(({id,name})=>({id,name}))};
  const scope=hash([rule,uid,company,actor.position.id,actor.accessRevision,runtime.revision,actor.features,profile.companyId,
    profile.teamId,profile.linkedCompanyIds,profile.role,profile.roles,profile.systemRole,profile.accountType,profile.additionalPositions]);
  return {uid,scope,tx,db,company:company.name,choices,enabled:runtime.schedulerEnabled};
}
export type Owner=Awaited<ReturnType<typeof owner>>;
const money=(n:unknown)=>Number.isSafeInteger(n)&&Math.abs(Number(n))<=1e12;
function project(id:string,r:any,names:Map<string,string>):Entry|null{
  if(!r||r.id!==id||!key(id)||r.transactionType!=='매출'||!validDate(r.date)||
    !names.has(r.partnerId)||!money(r.totalAmount)||!money(r.paymentAmount)||
    (r.matchedEntryId!=null&&r.matchedEntryId!==''&&!key(r.matchedEntryId))||
    (r.companyId&&r.companyId!=='home')||(r.tenantKey&&r.tenantKey!=='cheongyeon'))return null;
  return {id,partner:r.partnerId,date:r.date,total:r.totalAmount,paid:r.paymentAmount,target:r.matchedEntryId||'',
    deleted:!!r.deletedAt,advance:r.sourceType==='advanceUsage'};
}
export async function read(a:Owner,c:Config,now:number,previous?:Point){
  const {db,tx,choices}=a,names=new Map(choices.partners.map(p=>[p.id,p.name]));
  const selected=(r:Entry)=>c.partner==='all'||r.partner===c.partner;
  const fetchRows=async(name:string)=>{
    const result=await tx.get(db.collection(name).where('practice','==',lab).limit(1001));
    guard(result.size<=1000,'원장 범위가 너무 큽니다. 점검을 중지했습니다.');
    return result.docs.filter(d=>scoped(d.data())&&d.get('transactionType')==='매출');
  };
  const [source,rows,logs]=await Promise.all([previous?undefined:tx.get(bucket('sources').doc(c.base)),fetchRows(ledger),fetchRows(journal)]);
  const decode=(id:string,row:any)=>{
    const value=project(id,row,names);
    guard(value,'거래 행 ID, 거래처 ID 또는 금액을 확인할 수 없습니다. 정정을 보류하세요.');
    return value!;
  };
  const sort=(x:Entry,y:Entry)=>x.id.localeCompare(y.id);
  let base=previous;
  if(!base){
    const data=source?.data();
    guard(scoped(data)&&Number.isSafeInteger(data.at)&&koreaDay(data.at)===c.base&&Array.isArray(data.rows)&&data.rows.length<=1000,
      '같은 사업자의 저장본을 찾을 수 없습니다.');
    const prior:Entry[]=data.rows.map((r:any)=>decode(r.id,r)).filter(selected).sort(sort);
    guard(new Set(prior.map(e=>e.id)).size===prior.length,'저장본의 거래 행 ID가 중복됩니다.');
    base={at:data.at,rows:prior};
  }
  guard(base.at<=now,'비교할 저장본 날짜를 확인하세요.');
  const live={at:now,rows:rows.map(d=>decode(d.id,d.data())).filter(selected).sort(sort)};
  const allowed=new Set([...base.rows,...live.rows].map(e=>e.id));
  const events:Event[]=[];
  for(const doc of logs){
    const r=doc.data(),id=r.entryId;
    if(!allowed.has(id)||!key(doc.id))continue;
    const at=r.createdAt?.toMillis?.()??Date.parse(r.createdAtIso);
    if(!Number.isSafeInteger(at)||at<=base.at||at>now)continue;
    const before=project(id,r.before,names),after=project(id,r.after,names);
    const valid=(r.action==='created'&&!r.before&&!!after||r.action==='deleted'&&!!before&&(!r.after||!!after?.deleted)||
      r.action==='updated'&&!!before&&!!after)&&(!before||selected(before))&&(!after||selected(after));
    events.push({id:doc.id,entry:id,at,valid,before:valid?before:null,after:valid?after:null});
  }
  const view=compare(base,live,events,c.asOf,choices.partners);
  guard(view.findings.length<=200&&Buffer.byteLength(JSON.stringify(view))<140000&&Buffer.byteLength(JSON.stringify(live))<250000,
    '점검할 자료가 너무 많습니다. 거래처를 선택하세요.');
  const label=c.partner==='all'?'전체 거래처':names.get(c.partner)+' · '+c.partner;
  const stamp=hash([rule,c.base,c.asOf,c.partner,view,label,live.rows.filter(e=>e.date<=c.asOf)]);
  return {view:{...view,label,asOf:c.asOf,partner:c.partner,stamp},live,vector:hash(balanceVector(live.rows,c.asOf))};
}
export type View=Awaited<ReturnType<typeof read>>['view'];
