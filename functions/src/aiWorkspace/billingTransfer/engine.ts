import {isDeepStrictEqual} from 'node:util';
import {randomUUID} from 'node:crypto';
import {invalid} from '../routines/logic';
import {guard,hash} from '../routines/storage';
import {reject} from '../intakeFields';
import {Asset,catalog,clean,Conditions,nameOf,parseRequest} from './model';
import {categories,planAsset,View} from './logic';
import {deny,Owner,read,refFor} from './store';
import {validateReview} from './consultState';

type Plan={from:string;to:string;day:string;views:View[];reverse:boolean};
type Draft={uid:string;consultId?:string;scope:string;status:'pending'|'saved'|'cancelled';expires:number;conditions:Conditions;
  version:string;stamp:string;before:Asset[];after:Asset[];plan:Plan;savedAt?:number;verified?:string};
const tickets=(a:Owner)=>a.db.collection('requests');
const stale=()=>reject('aborted','청구 원장·이력 또는 마감 상태가 바뀌었습니다. 다시 조회하세요.');
const changed=(d:Draft)=>d.plan.views.filter(v=>!v.hold);
const visible=(d:Draft,id:string)=>({id,plan:d.plan,expires:d.expires});
export async function desk(a:Owner,question?:unknown){
  const [scope,recent]=await Promise.all([read(a,catalog.map(i=>i.id)),
    a.tx.get(tickets(a).where('scope','==',a.scope).where('status','==','saved').orderBy('savedAt','desc').limit(8))]);
  const assets=scope.assets.map(({sources,bills,...info})=>info);
  const history=recent.docs.filter(d=>d.get('uid')===a.uid).map(d=>{
    const record=d.data() as Draft;
    return {id:d.id,at:record.savedAt,day:record.plan.day,from:record.plan.from,to:record.plan.to,reverse:record.plan.reverse,
      done:changed(record).length,held:record.plan.views.length-changed(record).length};
  });
  return {teams:a.ctx.teams,assets,history,...(question===undefined?{}:{selection:parseRequest(question,a.ctx)})};
}
async function ticket(a:Owner,id:unknown){
  if(typeof id!=='string'||!/^[a-f0-9-]{36}$/.test(id))return invalid('변경안 번호를 확인하세요.');
  const ref=tickets(a).doc(id);
  const draft=(await a.tx.get(ref)).data() as Draft|undefined;
  if(!draft||draft.uid!==a.uid||draft.scope!==a.scope)return deny();
  return {draft,ref};
}
function create(a:Owner,c:Conditions,now:number,version:string,before:Asset[],after:Asset[],plan:Plan,consult?:{id:string;deadline:number}){
  const id=randomUUID();
  const d:Draft={...(consult?{consultId:consult.id}:{}),uid:a.uid,scope:a.scope,status:'pending',expires:Math.min(now+600000,consult?.deadline??Infinity),conditions:c,version,stamp:a.stamp,before,after,plan};
  guard(Buffer.byteLength(JSON.stringify(d))<500000,'청구 자료가 많습니다. 자산을 나눠서 조회하세요.');
  a.tx.create(tickets(a).doc(id),d);
  return visible(d,id);
}
// Chat and the original editor must compute the same plan, including holds and month boundaries.
export async function compareTransfer(a:Owner,input:unknown){
  const c=clean(input,a.ctx);
  const {assets,version}=await read(a,c.ids);
  const changes=assets.map(asset=>planAsset(asset,c,a.ctx));
  const plan:Plan={from:nameOf(a.ctx,c.from),to:nameOf(a.ctx,c.to),day:c.day,reverse:false,views:changes.map(x=>x.view)};
  return {c,assets,version,plan,after:changes.map(x=>x.next),proof:hash([a.scope,version,c,plan])};
}
export async function preview(a:Owner,input:unknown,now:number,consult?:{id:string;deadline:number}){
  const {c,assets,version,plan,after}=await compareTransfer(a,input);
  return create(a,c,now,version,assets,after,plan,consult);
}
export async function reviewFromChat(a:Owner,input:unknown,now:number,expected:string){
  const {c,assets,version,plan,after,proof}=await compareTransfer(a,input);
  if(!expected||proof!==expected||!plan.views.some(v=>!v.hold))return stale();
  return create(a,c,now,version,assets,after,plan);
}
async function check(a:Owner,d:Draft,now:number):Promise<void>{
  if(d.status!=='pending'||now>=d.expires)return reject('failed-precondition','취소되었거나 검토 시간이 지났습니다. 다시 조회하세요.');
  const latest=await read(a,d.conditions.ids);
  if(latest.version!==d.version||!isDeepStrictEqual(d.before,latest.assets))return stale();
  if(!d.plan.reverse){
    const again=latest.assets.map(v=>planAsset(v,d.conditions,a.ctx));
    if(!isDeepStrictEqual(again.map(v=>v.view),d.plan.views)||!isDeepStrictEqual(again.map(v=>v.next),d.after))return stale();
  }
}
export async function consultOriginal(a:Owner,id:unknown,now:number){
  const {ref,draft}=await ticket(a,id);
  guard(!draft.plan.reverse&&!draft.consultId,'처음 비교한 변경안에서만 담당자 확인을 요청할 수 있습니다.');
  await check(a,draft,now);
  return {ref,conditions:draft.conditions};
}
export async function guide(a:Owner,id:unknown,now:number,charge:boolean){
  const {draft,ref:ticketRef}=await ticket(a,id);
  if(draft.consultId)await validateReview(a,draft.consultId,ticketRef.id,draft.conditions,now);
  await check(a,draft,now);
  if(charge){
    const ref=a.db.collection('limits').doc(hash(a.uid)),old=(await a.tx.get(ref)).data();
    const minute=Math.floor(now/60000),count=old?.minute===minute?Number(old.count):0;
    if(count>=5)return reject('resource-exhausted','잠시 후 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  return categories(draft.plan.views);
}
export async function cancel(a:Owner,id:unknown,now:number){
  const {draft,ref}=await ticket(a,id);
  guard(draft.status!=='saved','이미 반영됐습니다. 이력을 다시 조회하세요.');
  if(draft.status==='pending'){
    if(draft.consultId){
      const inquiry=await validateReview(a,draft.consultId,ref.id,draft.conditions,now);
      a.tx.update(inquiry,{activeId:'',activeUntil:0});
    }
    a.tx.update(ref,{status:'cancelled'});
  }
  return {cancelled:true};
}
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid('자산별 변경 내역을 확인하고 승인하세요.');
  const {draft:d,ref}=await ticket(a,input.id);
  if(d.status==='saved')return true;
  const inquiry=d.consultId?await validateReview(a,d.consultId,ref.id,d.conditions,now):undefined;
  await check(a,d,now);
  guard(changed(d).length,'적용할 수 있는 자산이 없습니다.');
  // A hold never updates that asset, even if some of its bills were individually movable.
  for(const v of d.plan.views){
    const next=d.after.find(row=>row.id===v.id)!;
    if(!v.hold)a.tx.update(refFor(v.id),{history:next.history,bills:next.bills,lastChange:ref.id});
    a.tx.create(ref.collection('outcomes').doc(v.id),{asset:v.id,kind:v.kind,
      status:v.hold?'held':d.plan.reverse?'restored':'applied',reason:v.hold,totals:v.totals,savedAt:now});
  }
  if(inquiry)a.tx.update(inquiry,{status:'applied',appliedAt:now});
  a.tx.update(ref,{status:'saved',savedAt:now});
  return false;
}
export async function receipt(a:Owner,id:unknown){
  const {draft:d,ref}=await ticket(a,id);
  if(d.status!=='saved')return invalid('저장한 변경 이력을 선택하세요.');
  const [current,logs]=await Promise.all([read(a,d.conditions.ids),
    a.tx.getAll(...d.conditions.ids.map(k=>ref.collection('outcomes').doc(k)))]);
  const verified=d.stamp===current.stamp&&(!d.verified||d.verified===current.version)&&isDeepStrictEqual(d.after,current.assets)&&
    logs.every((log,i)=>log.exists&&log.get('asset')===d.plan.views[i].id&&log.get('status')===(d.plan.views[i].hold?'held':d.plan.reverse?'restored':'applied')&&
      isDeepStrictEqual(log.get('totals'),d.plan.views[i].totals));
  if(verified&&!d.verified)a.tx.update(ref,{verified:current.version});
  return {id:ref.id,plan:d.plan,savedAt:d.savedAt,verified};
}
export async function undo(a:Owner,id:unknown,now:number){
  const {draft:d}=await ticket(a,id);
  if(d.status!=='saved'||d.plan.reverse||!d.verified)return stale();
  const current=await read(a,d.conditions.ids);
  if(d.verified!==current.version||!isDeepStrictEqual(current.assets,d.after))return stale();
  return create(a,d.conditions,now,current.version,d.after,d.before,{...d.plan,reverse:true});
}
