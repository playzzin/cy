import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {reject} from '../intakeFields';
import {accountActive,guard,hash} from '../routines/storage';
import {invalid} from '../routines/logic';
import {Config,due,Point,rule,validate} from './logic';
import {bucket,deny,inLab,Owner,owner,read,View} from './store';

type Watch={id:string;uid:string;scope:string;rule:number;c:Config;version:string;active:boolean;
  next:number;point:Point|null;vector:string;last:number;result:string;note:string;updated:number};
const key=(id:unknown)=>typeof id==='string'&&/^[a-f0-9-]{32,64}$/.test(id)?id:invalid();
const own=(a:Owner,data?:FirebaseFirestore.DocumentData)=>data&&data.uid===a.uid&&data.scope===a.scope?data:deny();
const slot=(a:Owner,c:Config)=>hash([a.scope,c.mode,c.partner,c.asOf,c.mode==='changed'?'':c.base]);
const watches=async(a:Owner)=>(await a.tx.get(bucket('plans').where('scope','==',a.scope))).docs.map(d=>own(a,d.data()) as Watch);
export async function list(a:Owner,now:number){
  const docs=await a.tx.get(bucket('reports').where('scope','==',a.scope).orderBy('at','desc').limit(30));
  const results=docs.docs.map(d=>own(a,d.data())).filter(d=>d.expires>now)
    .map(({id,c,at,view:v})=>({id,c,at,label:v.label,baseAt:v.baseAt,returned:v.returned,held:v.held,
      delta:v.held&&v.held===v.findings.length&&!v.unchanged?null:v.liveTotal-v.oldTotal}));
  const plans=(await watches(a)).sort((x,y)=>y.updated-x.updated).map(({uid,scope,vector,point,rule,...item})=>item);
  return {company:a.company,enabled:a.enabled,choices:a.choices,results,plans};
}
export async function preview(a:Owner,input:any,now:number){
  const c=validate(input.settings,a.choices,now);
  guard(c.mode==='once'||a.enabled,'자동 점검이 중지됐습니다. 이번 한 번만 사용할 수 있습니다.');
  const {view}=await read(a,c,now);
  const id=randomUUID(),next=due(c,now);
  const expires=Math.min(now+600000,['once','changed'].includes(c.mode)?Infinity:next);
  const prior=c.mode==='once'?null:await a.tx.get(bucket('plans').doc(slot(a,c)));
  a.tx.create(bucket('reviews').doc(id),{uid:a.uid,scope:a.scope,stamp:view.stamp,expires,c,version:prior?.get('version')||''});
  return {id,c,at:now,expires,next,view};
}
export async function recheck(a:Owner,id:string,now:number){
  const data=own(a,(await a.tx.get(bucket('reviews').doc(key(id)))).data());
  guard(data.expires>now,'확인 기한이 지났습니다. 새로 비교하세요.');
  const c=validate(data.c,a.choices,now),snapshot=await read(a,c,now);
  guard(data.stamp===snapshot.view.stamp,'원장 또는 이력이 바뀌었습니다. 새로 비교하세요.');
  return {c,...snapshot};
}
async function save(a:Owner,c:Config,view:View,at:number,previous:Point|null=null,event=''){
  const id=hash([a.scope,c,view.stamp,event]);
  const ref=bucket('reports').doc(id),prior=(await a.tx.get(ref)).data();
  if(prior&&own(a,prior).expires>at)return {resultId:id,reused:true};
  a.tx.set(ref,{id,uid:a.uid,scope:a.scope,at,c,previous,view,expires:at+30*86400000});
  return {resultId:id,reused:false};
}
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid('미리보기 확인이 필요합니다.');
  const ref=bucket('reviews').doc(key(input.id));
  const proof=own(a,(await a.tx.get(ref)).data());
  if(proof.answer)return proof.answer;
  const {c,view,live,vector}=await recheck(a,input.id,now);
  guard(view.available,'비교 근거가 없어 저장할 수 없습니다.');
  let answer:{planId?:string;resultId?:string;reused:boolean};
  if(c.mode==='once')answer=await save(a,c,view,now);
  else{
    guard(a.enabled,'자동 점검이 중지됐습니다.');
    const id=slot(a,c),plans=await watches(a),old=plans.find(p=>p.id===id);
    if(old?.active&&old.c.time===c.time)answer={planId:id,reused:true};
    else{
      guard(!old?.active,'같은 범위의 예약을 먼저 중지하세요.');
      if((old?.version||'')!==proof.version)reject('aborted','예약 상태가 바뀌었습니다. 다시 비교하세요.');
      guard(old||plans.length<12,'보관 중인 예약은 12개까지 허용됩니다.');
      const watch:Watch={id,scope:a.scope,uid:a.uid,rule,c,version:randomUUID(),active:true,updated:now,next:due(c,now),
        point:c.mode==='changed'?live:null,vector,last:0,result:'',note:''};
      a.tx.set(bucket('plans').doc(id),watch);
      answer={planId:id,reused:false};
    }
  }
  a.tx.update(ref,{answer});
  return answer;
}
export async function inspect(a:Owner,id:string,now:number){
  const saved=own(a,(await a.tx.get(bucket('reports').doc(key(id)))).data());
  guard(saved.expires>now,'보관 기한이 지났습니다.');
  const c=validate(saved.c,a.choices,now),{view}=await read(a,c,now,saved.previous);
  return {c,at:saved.at,saved:saved.view,current:view,stale:saved.view.stamp!==view.stamp};
}
export async function manage(a:Owner,input:any,now:number){
  const ref=bucket('plans').doc(key(input.id));
  const plan=own(a,(await a.tx.get(ref)).data());
  if(input.version!==plan.version)reject('aborted','예약 상태가 바뀌었습니다. 다시 불러오세요.');
  if(input.action==='remove'){
    if(input.confirmed!==true)return invalid('예약 삭제 확인이 필요합니다.');
    a.tx.delete(ref);
  }else a.tx.update(ref,{active:false,next:0,point:null,version:randomUUID(),updated:now,note:'직접 중지'});
  return {ok:true};
}
async function runPlan(doc:FirebaseFirestore.QueryDocumentSnapshot,at:number){
  const initial=doc.data() as Watch,ref=doc.ref;
  const matches=(p?:FirebaseFirestore.DocumentData)=>p?.active&&p.next===initial.next&&p.next<=at&&p.version===initial.version;
  try{
    await accountActive(initial.uid);
    return await admin.firestore().runTransaction(async tx=>{
      const plan=(await tx.get(ref)).data() as Watch;
      if(!matches(plan))return 'skipped';
      const a=await owner(tx,plan.uid);
      if(!a.enabled||a.scope!==plan.scope||plan.rule!==rule)return deny();
      const c=validate(plan.c,a.choices,at);
      if(c.mode==='once'||slot(a,c)!==plan.id||plan.id!==doc.id||!!plan.point!==(c.mode==='changed'))return deny();
      const {view,vector,live}=await read(a,c,at,plan.point||undefined);
      const next=due(c,at);
      if(c.mode==='changed'&&vector===plan.vector){
        tx.update(ref,{next});
        return 'unchanged';
      }
      const result=await save(a,c,view,at,plan.point,plan.id+'@'+plan.next);
      tx.update(ref,{next,vector,point:plan.point?live:null,last:at,result:result.resultId,updated:at,version:randomUUID(),
        note:'재등장 후보 '+view.returned+'건 · 정정 보류 '+view.held+'건'});
      return 'processed';
    });
  }catch(e){
    if(!['permission-denied','failed-precondition','invalid-argument','auth/user-not-found','resource-exhausted'].includes(e?.code))throw e;
    await admin.firestore().runTransaction(async tx=>{
      if(matches((await tx.get(ref)).data()))tx.update(ref,{active:false,next:0,point:null,updated:at,version:randomUUID(),
        note:'권한·소속·원장 또는 규칙 변경으로 중지'});
    });
    return 'paused';
  }
}
export async function sweepBalance(now=Date.now()){
  if(!inLab())return [];
  const docs=await bucket('plans').where('next','>',0).where('next','<=',now).orderBy('next').limit(60).get();
  const states:string[]=[];
  for(const doc of docs.docs){
    try{states.push(await runPlan(doc,now));}catch{states.push('retry');}
  }
  for(const name of ['reviews','reports'] as const){
    const expired=await bucket(name).where('expires','<=',now).limit(150).get();
    if(!expired.empty){
      const batch=admin.firestore().batch();
      expired.docs.forEach(d=>batch.delete(d.ref,{lastUpdateTime:d.updateTime}));
      await batch.commit();
    }
  }
  return states;
}
