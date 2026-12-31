import {randomUUID} from 'node:crypto';
import {guard} from '../routines/storage';
import {invalid} from '../routines/logic';
import {reject} from '../intakeFields';
import {clean,Conditions} from './model';
import {deny,Owner,read} from './store';
import {planAsset} from './logic';
import {consultOriginal,preview} from './engine';
import {candidates,cases,checkPeer,Consultation,getCase,minutes,phase,requireConsult,reviewer,reviewerLabel,summary} from './consultState';

const changed=():never=>reject('aborted','원장이나 마감 상태가 바뀌었습니다. 원본을 다시 확인하세요.');
const confirmed=(input:any)=>{if(input.confirmed!==true)invalid('내용을 직접 확인해 주세요.');};
function envelope(a:Owner,c:Consultation,id:string,now:number){
  const options=candidates(a,c.conditions);
  const sourceLink='/reports/ai-workspace?routine=consult&case='+id;
  const body='청구팀 확인을 부탁드립니다. 후보는 '+options.map(x=>x.name).join(' / ')+'입니다.';
  return {...summary(a,c,id,now),options,body,sourceLink,reviewer:reviewerLabel};
}

export async function inbox(a:Owner,now:number){
  requireConsult(a);
  const incoming=a.uid===reviewer;
  const docs=await a.tx.get(cases(a).where(incoming?'receiverScope':'senderScope','==',a.scope)
    .orderBy('sentAt','desc').limit(30));
  const items=docs.docs.flatMap(d=>{
    const c=d.data() as Consultation;
    if(c.status==='prepared'||(!incoming&&c.sender!==a.uid))return [];
    return [summary(a,c,d.id,now)];
  });
  return {incoming,items,reviewer:reviewerLabel,teams:a.ctx.teams};
}
export async function prepare(a:Owner,input:any,now:number){
  requireConsult(a);
  if(a.uid===reviewer)return deny();
  if(!minutes.includes(input.minutes)||((input.previous!==undefined)===(input.conditions!==undefined)))return invalid('요청 조건과 회신 기한을 확인하세요.');
  const peer=await checkPeer(a,reviewer);
  const c=input.previous===undefined?clean(input.conditions,a.ctx):(await consultOriginal(a,input.previous,now)).conditions;
  const source=await read(a,c.ids);
  const id=randomUUID();
  const data:Consultation={sender:a.uid,senderScope:a.scope,receiverScope:peer.scope,conditions:c,previous:input.previous||'',
    status:'prepared',prepareUntil:now+600000,deadline:now+input.minutes*60000,source:source.evidence};
  const result=envelope(a,data,id,now);
  a.tx.create(cases(a).doc(id),data);
  return {...result,conditions:c,prepareUntil:data.prepareUntil};
}
export async function send(a:Owner,input:any,now:number){
  confirmed(input);
  const {ref,data:c}=await getCase(a,input.id,'sender');
  if(c.sentAt!==undefined)return summary(a,c,ref.id,now);
  guard(phase(c,now)==='prepared','요청 미리보기가 만료됐습니다. 다시 준비하세요.');
  const prior=c.previous?await consultOriginal(a,c.previous,now):null;
  const {evidence}=await read(a,c.conditions.ids);
  if(evidence!==c.source)return changed();
  if(prior)a.tx.update(prior.ref,{status:'cancelled'});
  const update={status:'waiting' as const,sentAt:now};
  a.tx.update(ref,update);
  return summary(a,{...c,...update},ref.id,now);
}
function projection(a:Owner,c:Conditions,source:Awaited<ReturnType<typeof read>>){
  return candidates(a,c).map(t=>{
    const views=source.assets.map(x=>planAsset(x,{...c,to:t.id},a.ctx).view);
    return {...t,held:views.filter(v=>v.hold).length,
      reasons:[...new Set(views.map(v=>v.hold).filter(Boolean))],
      moved:views.reduce((n,v)=>n+v.totals.reduce((s,k)=>s+k.moved,0),0)};
  });
}
export async function detail(a:Owner,id:unknown,now:number){
  const {data:c,ref,incoming}=await getCase(a,id);
  guard(c.status!=='prepared','접수된 요청을 선택하세요.');
  const current=await read(a,c.conditions.ids);
  const open=['waiting','replied','reviewing'].includes(phase(c,now));
  return {...envelope(a,c,ref.id,now),incoming,conditions:c.conditions,answerId:c.answer||'',
    activeId:!incoming&&c.activeId?c.activeId:'',
    appliedId:!incoming&&c.status==='applied'?c.activeId!:'',
    evidence:current.evidence,changed:current.evidence!==c.source,
    afterReply:!!c.replySource&&current.evidence!==c.replySource,
    sources:current.assets.map(asset=>({id:asset.id,name:asset.name,history:asset.history})),
    comparison:open?projection(a,c.conditions,current):[]};
}
export async function answer(a:Owner,input:any,now:number){
  confirmed(input);
  const {data:c,ref}=await getCase(a,input.id,'receiver');
  const choice=input.choice;
  if(choice!=='decline'&&!candidates(a,c.conditions).some(t=>t.id===choice))return invalid('후보 팀이나 반려를 선택하세요.');
  if(c.answeredAt!==undefined&&c.answer===choice&&c.replySource===input.evidence)return summary(a,c,ref.id,now);
  guard(phase(c,now)==='waiting','이미 처리했거나 기한이 지난 요청입니다.');
  const current=await read(a,c.conditions.ids);
  if(current.evidence!==input.evidence)return changed();
  const update={status:choice==='decline'?'declined' as const:'replied' as const,answer:choice,answeredAt:now,replySource:current.evidence};
  a.tx.update(ref,update);
  return summary(a,{...c,...update},ref.id,now);
}
export async function withdraw(a:Owner,input:any,now:number){
  confirmed(input);
  const {data:c,ref}=await getCase(a,input.id,'sender');
  if(c.status==='cancelled')return summary(a,c,ref.id,now);
  guard(['waiting','replied','reviewing'].includes(phase(c,now)),'현재 요청은 회수할 수 없습니다.');
  a.tx.update(ref,{status:'cancelled'});
  return summary(a,{...c,status:'cancelled'},ref.id,now);
}
// A reply supplies a choice, never an approval. Every recheck obtains a new ticket,
// invalidates the previous one, and computes the three months from the latest ledger.
export async function recheck(a:Owner,input:any,now:number){
  const {data:c,ref}=await getCase(a,input.id,'sender');
  guard(['replied','reviewing'].includes(phase(c,now))&&!!c.answer&&c.answer!=='decline','유효한 담당자 회신을 먼저 확인하세요.');
  if((input.previous||'')!==(c.activeId||''))return reject('aborted','다른 창이 먼저 검토를 시작했습니다. 회신을 다시 확인하세요.');
  const current=await read(a,c.conditions.ids);
  const result=await preview(a,{...c.conditions,to:c.answer},now,{id:ref.id,deadline:c.deadline});
  a.tx.update(ref,{activeId:result.id,activeUntil:result.expires});
  return {...result,sourceChanged:c.source!==current.evidence,replyChanged:c.replySource!==current.evidence};
}
