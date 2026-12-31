import * as admin from 'firebase-admin';
import {guard} from '../routines/storage';
import {invalid} from '../routines/logic';
import {Conditions,nameOf} from './model';
import {deny,Owner,owner} from './store';

// The second identity exists only in the isolated Auth emulator. Never route to
// a directory entry, an email address or a phone number supplied by a prompt.
export const reviewer='cy-agent-demo-reviewer';
export const reviewerLabel='가상 청구 담당자';
export const minutes=[10,30,60,1440];
export type Consultation={
  sender:string;senderScope:string;receiverScope:string;conditions:Conditions;previous:string;
  status:'prepared'|'waiting'|'replied'|'declined'|'cancelled'|'applied';
  prepareUntil:number;deadline:number;source:string;sentAt?:number;
  answer?:string;answeredAt?:number;replySource?:string;activeId?:string;activeUntil?:number;appliedAt?:number;
};
export const cases=(a:Owner)=>a.db.collection('consultations');
export const requireConsult=(a:Owner)=>{
  if(!a.canConsult)deny();
};
export function phase(c:Consultation,now:number){
  if(c.status==='prepared')return now>=c.prepareUntil?'expired':'prepared';
  if(c.status!=='waiting'&&c.status!=='replied')return c.status;
  if(now>=c.deadline)return 'expired';
  if(c.status==='replied'&&c.activeId&&now<c.activeUntil!)return 'reviewing';
  return c.status;
}
export function candidates(a:Owner,c:Conditions){
  const options=a.ctx.teams.filter(t=>t.id!==c.from);
  guard(options.length===2&&options.some(t=>t.id===c.to),'기존 팀을 제외한 후보 두 팀을 확인하세요.');
  return [options.find(t=>t.id===c.to)!,options.find(t=>t.id!==c.to)!];
}
export async function checkPeer(a:Owner,uid:string){
  requireConsult(a);
  if(a.uid===uid)return deny();
  const user=await admin.auth().getUser(uid).catch(()=>null);
  if(!user||user.disabled)return deny();
  const other=await owner(a.tx,uid);
  requireConsult(other);
  return other;
}
export async function getCase(a:Owner,id:unknown,side:'sender'|'receiver'|'either'='either'){
  requireConsult(a);
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return invalid('확인 요청 번호를 확인하세요.');
  const ref=cases(a).doc(id);
  const data=(await a.tx.get(ref)).data() as Consultation|undefined;
  if(!data)return deny();
  const incoming=a.uid===reviewer;
  if((side==='receiver'&&!incoming)||(side==='sender'&&incoming)||
    (incoming&&(data.status==='prepared'||a.scope!==data.receiverScope))||
    (!incoming&&(data.sender!==a.uid||a.scope!==data.senderScope)))return deny();
  const peer=await checkPeer(a,incoming?data.sender:reviewer);
  if(peer.scope!==(incoming?data.senderScope:data.receiverScope))return deny();
  return {ref,data,incoming};
}
export function summary(a:Owner,c:Consultation,id:string,now:number){
  return {id,status:phase(c,now),sentAt:c.sentAt||0,deadline:c.deadline,answeredAt:c.answeredAt||0,
    answer:c.answer&&c.answer!=='decline'?nameOf(a.ctx,c.answer):'',appliedAt:c.appliedAt||0,day:c.conditions.day,count:c.conditions.ids.length};
}
export async function validateReview(a:Owner,caseId:string,draftId:string,c:Conditions,now:number){
  const {ref,data}=await getCase(a,caseId,'sender');
  guard(phase(data,now)==='reviewing'&&data.activeId===draftId&&data.answer===c.to&&data.conditions.from===c.from&&
    data.conditions.day===c.day&&JSON.stringify(data.conditions.ids)===JSON.stringify(c.ids),
    '회신 또는 검토안이 변경되었습니다. 회신함에서 다시 확인하세요.');
  return ref;
}
