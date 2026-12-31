import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {Timestamp} from 'firebase-admin/firestore';
import {editById} from '../../dailyReportEditor';
import {invalid} from '../routines/logic';
import {guard,hash} from '../routines/storage';
import {reject} from '../intakeFields';
import {Check,Edit,interpret} from './logic';
import {deny,inspect,Owner,propose,reportId,scoped} from './store';

type Summary=Awaited<ReturnType<typeof propose>>['summary'];
type Draft={uid:string;scope:string;reportId:string;version:string;edits:Edit[];undo:boolean;expires:number;
  summary:Summary;status:'pending'|'cancelled'|'saved';savedAt?:number;logId?:string;verifiedVersion?:string};
const requests=(a:Owner)=>a.db.collection('requests');
const minutes=10;
const stale=()=>reject('failed-precondition','원본이 바뀌었거나 검토 시간이 지났습니다. 다시 조회하세요.');
const assertId=(v:unknown)=>typeof v==='string'&&/^[a-f0-9-]{36}$/.test(v)?v:invalid('점검 번호를 확인하세요.');
async function ticket(a:Owner,rawId:unknown){
  const ref=requests(a).doc(assertId(rawId));
  const draft=(await a.tx.get(ref)).data() as Draft|undefined;
  if(!draft||draft.uid!==a.uid||draft.scope!==a.scope)return deny();
  return {ref,draft};
}
export async function desk(a:Owner){
  const [reports,history]=await Promise.all([
    a.tx.get(a.db.collection('daily_reports').limit(16)),
    a.tx.get(requests(a).where('scope','==',a.scope).where('status','==','saved').orderBy('savedAt','desc').limit(8))
  ]);
  guard(reports.size<=15,'가상 일보 목록을 확인하세요.');
  const items=await Promise.all(reports.docs.filter(d=>scoped(d.data())).map(d=>inspect(a,reportId(d.id)).then(s=>s.report)));
  const recent=history.docs.filter(d=>d.get('uid')===a.uid).map(d=>({id:d.id,at:d.get('savedAt'),site:d.get('summary.site'),
    date:d.get('summary.date'),undo:d.get('undo'),count:d.get('summary.changes').length}));
  return {reports:items,recent};
}
export async function open(a:Owner,question:unknown){
  const data=await desk(a);
  return question===undefined?data:{...data,selection:interpret(question,data.reports)};
}
export async function preview(a:Owner,input:any,now:number,undo=false){
  const id=randomUUID(),report=reportId(input.reportId);
  const {summary}=await propose(a,report,input.version,input.edits,undo);
  const expires=now+minutes*60000;
  const draft:Draft={uid:a.uid,scope:a.scope,reportId:report,version:input.version,edits:input.edits,undo,summary,expires,status:'pending'};
  a.tx.create(requests(a).doc(id),draft);
  return {id,summary,expires};
}
export async function cancel(a:Owner,id:unknown){
  const {ref,draft}=await ticket(a,id);
  guard(draft.status!=='saved','이미 반영됐습니다. 정정 이력을 다시 조회하세요.');
  if(draft.status==='pending')a.tx.update(ref,{status:'cancelled'});
  return {cancelled:true};
}
async function recheck(a:Owner,draft:Draft,now:number){
  if(draft.status!=='pending'||now>=draft.expires)return stale();
  const current=await propose(a,draft.reportId,draft.version,draft.edits,draft.undo);
  if(!isDeepStrictEqual(current.summary,draft.summary))return stale();
  return current;
}
export async function checks(a:Owner,id:unknown,now:number,charge:boolean):Promise<Check[]>{
  const {draft}=await ticket(a,id);
  const {summary}=await recheck(a,draft,now);
  if(charge){
    const ref=a.db.collection('limits').doc(hash(a.uid)),old=(await a.tx.get(ref)).data();
    const minute=Math.floor(now/60000),count=old?.minute===minute?old.count:0;
    if(count>=5)return reject('resource-exhausted','잠시 뒤에 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  return summary.checks;
}

// One report per transaction. The client never supplies patches, totals, status, log IDs or unit prices.
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid('검토 후 직접 저장을 확인하세요.');
  const {ref,draft}=await ticket(a,input.id);
  if(draft.status==='saved')return true;
  const {edit,totals}=await recheck(a,draft,now);
  const timestamp=Timestamp.now();
  let logId='';
  const applied=await editById(a.db,a.tx,{action:'mutate',edits:[edit]},a.actor,timestamp,{
    units:'hundredths',onCommittedLog:id=>{logId=id;}
  });
  guard(logId&&applied.changedIds?.length===1&&applied.changedIds[0]===draft.reportId,'정정 결과를 확인하지 못했습니다.');
  a.tx.update(ref,{status:'saved',savedAt:now,logId,totals,timestamp});
  return false;
}
export async function receipt(a:Owner,id:unknown){
  const {ref,draft}=await ticket(a,id);
  if(draft.status!=='saved'||!draft.logId)return invalid('저장된 정정 이력을 선택하세요.');
  const [state,log,proof,doc]=await Promise.all([
    inspect(a,draft.reportId),a.tx.get(a.db.collection('daily_report_logs').doc(draft.logId)),
    a.tx.get(ref),a.tx.get(a.db.collection('daily_reports').doc(draft.reportId))
  ]);
  const {report,counters}=state,s=draft.summary;
  const logged=log.exists&&log.get('actor.uid')===a.uid&&log.get('reportId')===draft.reportId&&
    log.get('createdAt')?.isEqual(proof.get('timestamp'))&&log.get('workerChanges.updated').length===s.changes.length;
  const totals=proof.get('totals') as {id:string;field?:string;expected:number}[];
  const matched=logged&&doc.get('updatedAt')?.isEqual(proof.get('timestamp'))&&
    report.amount===s.afterAmount&&report.days===s.afterDays&&
    s.changes.every(c=>report.rows[c.index]?.workerId===c.workerId&&report.rows[c.index]?.manDay===c.manDay)&&
    totals.every(c=>c.expected===Math.round(counters.find(d=>d.id===c.id)?.get(c.field||'totalManDay')*100));
  const verified=!!(matched&&(!draft.verifiedVersion||draft.verifiedVersion===report.version));
  if(verified&&!draft.verifiedVersion)a.tx.update(ref,{verifiedVersion:report.version});
  return {id:ref.id,summary:s,savedAt:draft.savedAt,logId:draft.logId,verified,report};
}
export async function undo(a:Owner,id:unknown,now:number){
  const {draft}=await ticket(a,id);
  if(draft.status!=='saved'||draft.undo||!draft.verifiedVersion)return stale();
  const edits=draft.summary.changes.map(c=>({index:c.index,workerId:c.workerId,manDay:c.before}));
  return preview(a,{reportId:draft.reportId,version:draft.verifiedVersion,edits},now,true);
}
