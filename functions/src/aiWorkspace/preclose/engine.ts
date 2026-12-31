import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {reject} from '../intakeFields';
import {accountActive,guard,hash} from '../routines/storage';
import {invalid} from '../routines/logic';
import {nextCheck,rule,Settings,validate} from './calendar';
import {bucket,deny,Evidence,inLab,Owner,owner,read,report} from './store';

type Plan={id:string;scope:string;uid:string;rule:number;c:Settings;version:string;active:boolean;
  next:number;target:string;stamp:string;last:number;result:string;note:string;updated:number};
const key=(id:unknown)=>typeof id==='string'&&/^[0-9a-f-]{32,64}$/.test(id)?id:invalid();
const slot=(a:Owner,c:Settings)=>hash([a.scope,c.teamId,c.mode,c.mode==='changed'?c.month:'']);
const own=(a:Owner,d?:FirebaseFirestore.DocumentData)=>d&&d.scope===a.scope&&d.uid===a.uid?d:deny();
const plans=async(a:Owner)=>(await a.tx.get(bucket('plans').where('scope','==',a.scope))).docs.map(d=>own(a,d.data()) as Plan);
export async function list(a:Owner,now:number){
  const docs=await a.tx.get(bucket('receipts').where('scope','==',a.scope).orderBy('at','desc').limit(30));
  const results=docs.docs.map(d=>own(a,d.data())).filter(d=>d.expires>now)
    .map(({value:v})=>({id:v.id,month:v.month,teamId:v.teamId,label:v.label,mode:v.mode,at:v.at,total:v.total,count:v.count,available:v.available}));
  return {teams:a.teams,company:a.company.name,enabled:a.enabled,now,results,
    plans:(await plans(a)).sort((a,b)=>b.updated-a.updated).map(({uid,scope,stamp,rule,...plan})=>plan)};
}
export async function preview(a:Owner,input:any,now:number){
  const c=validate(input.settings,a.teams);
  guard(c.mode==='once'||a.enabled,'자동 점검이 중지됐습니다. 이번 한 번만 점검할 수 있습니다.');
  const due=nextCheck(c,now),view=await read(a,c.month,c.teamId);
  guard(c.mode!=='changed'||view.available,'원장 변경을 감시할 수 있는 가상 정산 월을 선택하세요.');
  const prior=c.mode==='once'?null:await a.tx.get(bucket('plans').doc(slot(a,c)));
  const expires=Math.min(now+600000,c.mode==='monthly'?due.at:Infinity);
  const id=randomUUID();
  a.tx.create(bucket('previews').doc(id),{uid:a.uid,scope:a.scope,c,stamp:view.stamp,expires,version:prior?.get('version')||'',due});
  return {id,c,expires,due,example:report(a,c,view,now)};
}
async function save(a:Owner,c:Settings,view:Evidence,now:number){
  const value=report(a,c,view,now);
  const ref=bucket('receipts').doc(value.id);
  const old=(await a.tx.get(ref)).data();
  if(old&&own(a,old).expires>now)return {resultId:value.id,reused:true};
  a.tx.set(ref,{uid:a.uid,scope:a.scope,at:now,expires:now+30*86400000,value});
  return {resultId:value.id,reused:false};
}
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid('점검 내용 확인이 필요합니다.');
  const ref=bucket('previews').doc(key(input.id));
  const proof=own(a,(await a.tx.get(ref)).data());
  if(proof.answer)return proof.answer;
  guard(proof.expires>now,'확인 기한이 지났습니다. 새로 점검하세요.');
  const c=validate(proof.c,a.teams);
  const view=await read(a,c.month,c.teamId);
  guard(c.mode==='monthly'||view.available,'저장할 가상 정산 자료가 없습니다.');
  guard(view.stamp===proof.stamp,'정산 또는 근거 자료가 바뀌었습니다. 새로 점검하세요.');
  let answer:{resultId?:string;planId?:string;reused:boolean};
  if(c.mode==='once'){
    answer=await save(a,c,view,now);
  }else{
    guard(a.enabled,'자동 점검이 중지됐습니다.');
    const id=slot(a,c),all=await plans(a),old=all.find(p=>p.id===id);
    if(old?.active&&old.c.time===c.time&&old.c.day===c.day)answer={planId:id,reused:true};
    else{
      if((old?.version||'')!==proof.version)reject('aborted','예약 상태가 바뀌었습니다. 새로고침하세요.');
      guard(!old?.active,'같은 범위의 예약을 먼저 중지하세요.');
      guard(old||all.length<12,'예약은 12개까지 보관합니다. 이전 예약을 삭제하세요.');
      const due=nextCheck(c,now);
      const plan:Plan={id,scope:a.scope,uid:a.uid,rule,c,version:randomUUID(),active:true,next:due.at,
        target:due.month,stamp:view.stamp,last:0,result:'',note:'',updated:now};
      a.tx.set(bucket('plans').doc(id),plan);
      answer={planId:id,reused:false};
    }
  }
  a.tx.update(ref,{answer});
  return answer;
}
export async function manage(a:Owner,input:any,now:number){
  const ref=bucket('plans').doc(key(input.id));
  const before=own(a,(await a.tx.get(ref)).data());
  if(input.version!==before.version)reject('aborted','예약 상태가 바뀌었습니다. 새로고침하세요.');
  if(input.action==='remove'){
    if(input.confirmed!==true)return invalid('삭제 확인이 필요합니다.');
    a.tx.delete(ref);
  }else a.tx.update(ref,{active:false,next:0,version:randomUUID(),note:'직접 중지',updated:now});
  return {ok:true};
}
export async function inspect(a:Owner,id:string,now:number){
  const stored=own(a,(await a.tx.get(bucket('receipts').doc(key(id)))).data());
  guard(stored.expires>now,'점검 결과의 보관 기간이 지났습니다.');
  const saved=stored.value as ReturnType<typeof report>;
  const fresh=await read(a,saved.month,saved.teamId);
  return {saved,checkedAt:now,stale:fresh.stamp!==saved.stamp,current:fresh};
}
async function processPlan(doc:FirebaseFirestore.QueryDocumentSnapshot,now:number){
  const first=doc.data() as Plan,ref=doc.ref;
  const match=(p?:FirebaseFirestore.DocumentData)=>p?.active&&p.next===first.next&&p.next<=now&&p.version===first.version;
  try{
    await accountActive(first.uid);
    return await admin.firestore().runTransaction(async tx=>{
      const p=(await tx.get(ref)).data() as Plan;
      if(!match(p))return 'skipped';
      const a=await owner(tx,p.uid);
      if(!a.enabled||a.scope!==p.scope||p.rule!==rule)return deny();
      const c=validate(p.c,a.teams);
      if(c.mode==='once'||slot(a,c)!==p.id||p.id!==doc.id||nextCheck(c,p.next-1).month!==p.target)return deny();
      const view=await read(a,p.target,c.teamId);
      const due=nextCheck(c,now);
      if(c.mode==='changed'&&view.stamp===p.stamp){
        tx.update(ref,{next:due.at});
        return 'unchanged';
      }
      const answer=await save(a,c,view,now);
      tx.update(ref,{last:now,result:answer.resultId,stamp:view.stamp,updated:now,version:randomUUID(),next:due.at,
        target:due.month,note:view.available?view.count+'건 확인':'가상 정산 자료 없음'});
      return answer.reused?'reused':'processed';
    });
  }catch(e){
    if(!['permission-denied','failed-precondition','invalid-argument','auth/user-not-found','resource-exhausted'].includes(e?.code))throw e;
    await admin.firestore().runTransaction(async tx=>{
      if(match((await tx.get(ref)).data()))tx.update(ref,{active:false,next:0,updated:now,version:randomUUID(),
        note:'권한·소속·점검 규칙 변경으로 자동 중지'});
    });
    return 'paused';
  }
}
export async function sweepPreclose(now=Date.now()){
  if(!inLab())return [];
  const due=await bucket('plans').where('next','>',0).where('next','<=',now).orderBy('next').limit(60).get();
  const states:string[]=[];
  for(const doc of due.docs){
    try{states.push(await processPlan(doc,now));}catch{states.push('retry');}
  }
  for(const key of ['previews','receipts'] as const){
    const expired=await bucket(key).where('expires','<=',now).limit(150).get();
    if(!expired.empty){
      const batch=admin.firestore().batch();
      expired.docs.forEach(d=>batch.delete(d.ref,{lastUpdateTime:d.updateTime}));
      await batch.commit();
    }
  }
  return states;
}
