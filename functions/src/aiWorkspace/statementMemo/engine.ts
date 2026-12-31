import * as admin from 'firebase-admin';
import {reject} from '../intakeFields';
import {guard,hash} from '../routines/storage';
import {append,Check,expectedOf,invalid,Memo,plain,Target,targetOf} from './model';
import {bucket,current,deny,memoRef,Owner,read,requests} from './store';

type Draft=Target&{uid:string;scope:string;bucket:string;status:'pending'|'cancelled'|'saved'|'restored';
  before:string;after:string;size:number;added:number;expires:number;savedAt?:FirebaseFirestore.Timestamp;restoredAt?:FirebaseFirestore.Timestamp;restoredHash?:string};
const time=()=>admin.firestore.FieldValue.serverTimestamp();
const fingerprint=(m:Memo)=>hash([m.status,m.revision,plain(m)]);
function pending(d:Draft,now:number){
  guard(d.status==='pending','이미 처리한 요청입니다. 청구메모를 다시 조회하세요.');
  guard(now<d.expires,'검토 시간이 지났습니다. 최신 메모로 다시 검토하세요.');
}
async function ticket(a:Owner,id:unknown){
  if(typeof id!=='string'||!/^[a-zA-Z0-9]{20}$/.test(id))return invalid();
  const ref=requests(a).doc(id);
  const snapshot=await a.tx.get(ref);
  const d=snapshot.data() as Draft|undefined;
  if(!d||d.uid!==a.uid||d.scope!==a.scope||d.bucket!==bucket(a,targetOf(d)))return deny();
  // The memo and its receipt are written by the same commit. Compare their
  // document versions, not the serverTimestamp transform's request time.
  return {ref,d,revision:snapshot.updateTime!.seconds+':'+snapshot.updateTime!.nanoseconds};
}
const conflict=async(a:Owner,t:Target)=>({kind:'conflict' as const,latest:await current(a,t)});
export async function preview(a:Owner,input:any,now:number){
  const t=targetOf(input);
  if(input.scope!==a.scope)return deny();
  const expected=expectedOf(input.expected);
  const original=await read(a,t);
  if(fingerprint(expected)!==fingerprint(original))return conflict(a,t);
  const memo=append(original,input.addition);
  const ref=requests(a).doc();
  const size=plain(original).length;
  const draft:Draft={...t,uid:a.uid,scope:a.scope,bucket:bucket(a,t),status:'pending',expires:now+600000,
    before:fingerprint(original),after:hash(memo),size,added:memo.length-size};
  // Do not copy either the memo or the user's command into approval records.
  a.tx.create(ref,draft);
  return {kind:'review' as const,id:ref.id,...t,memo,expires:draft.expires};
}
export async function cancel(a:Owner,id:unknown){
  const {ref,d}=await ticket(a,id);
  guard(d.status==='pending'||d.status==='cancelled','이미 처리한 메모입니다. 저장 기록을 확인하세요.');
  if(d.status==='pending')a.tx.update(ref,{status:'cancelled'});
  return {cancelled:true};
}
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid();
  const t=targetOf(input);
  const {ref,d}=await ticket(a,input.id);
  const {memo}=input;
  if(t.month!==d.month||t.teamKey!==d.teamKey||typeof memo!=='string'||hash(memo)!==d.after||
    fingerprint(expectedOf(input.expected))!==d.before)return invalid();
  if(d.status==='saved')return {kind:'commit' as const,reused:true};
  pending(d,now);
  const before=await read(a,d);
  if(fingerprint(before)!==d.before){
    const result=await conflict(a,t);
    a.tx.update(ref,{status:'cancelled'});
    return result;
  }
  // The preview binds a single append to this version of this team's statement.
  a.tx.set(memoRef(a,d),{memo,updatedAt:time()},{merge:true});
  a.tx.update(ref,{status:'saved',savedAt:time()});
  return {kind:'commit' as const,reused:false};
}
function matches(d:Draft,m:Memo,revision:string){
  return m.status==='present'&&hash(m.memo)===d.after&&m.revision===revision;
}
export async function receipt(a:Owner,id:unknown){
  const {d,ref,revision}=await ticket(a,id);
  guard(d.status==='saved'||d.status==='restored','저장 완료 기록이 없습니다. 최신 청구메모를 확인하세요.');
  const latest=await current(a,targetOf(d));
  const restored=d.status==='restored'&&latest.value.revision===revision&&hash(plain(latest.value))===d.restoredHash;
  const verified=d.status==='saved'&&matches(d,latest.value,revision);
  return {kind:'receipt' as const,id:ref.id,latest,verified,restored,wasRestored:d.status==='restored',size:d.size,at:d.savedAt!.toMillis()};
}
export async function restore(a:Owner,input:any):Promise<void>{
  if(input.confirmed!==true)return invalid();
  const {d,ref,revision}=await ticket(a,input.id);
  if(d.status==='restored')return;
  guard(d.status==='saved','되돌릴 저장 기록이 없습니다.');
  const latest=await read(a,d);
  if(!matches(d,latest,revision))reject('aborted','추가 이후 메모가 바뀌었습니다. 최신 내용을 유지합니다.');
  // Clearing an initially blank note follows the workbook's soft-clear semantics.
  a.tx.set(memoRef(a,d),{memo:plain(latest).slice(0,d.size),updatedAt:time()},{merge:true});
  a.tx.update(ref,{status:'restored',restoredAt:time(),restoredHash:hash(plain(latest).slice(0,d.size))});
}
export async function guide(a:Owner,id:unknown,now:number,charge:boolean){
  const {d}=await ticket(a,id);
  pending(d,now);
  if(fingerprint(await read(a,d))!==d.before)return reject('aborted','메모가 변경됐습니다. 최신 내용과 비교하세요.');
  if(charge){
    const ref=a.db.collection('limits').doc(hash(a.uid));
    const old=(await a.tx.get(ref)).data();
    const minute=Math.floor(now/60000),count=old?.minute===minute?Number(old.count):0;
    if(count>=5)return reject('resource-exhausted','잠시 뒤 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  const keys:Check[]=['scope',d.size?'original':'empty','addition'];
  if(d.size+d.added>2700)keys.push('size');
  return keys;
}
