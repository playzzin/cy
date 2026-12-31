import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {reject} from '../intakeFields';
import {conditions,Conditions,invalid,koreaDay,nextTime,previousWeek,ruleVersion} from './logic';
import {accountActive,deny,guard,hash,inLab,Owner,owner,readDaily,snapshot,store} from './storage';

const day=86400000;
type Plan={uid:string;scope:string;id:string;rule:number;version:string;c:Conditions;active:boolean;
  next:number;updated:number;last?:number;lastResult?:string;stamp?:string;reason:string};
const publicPlan=(p:Plan)=>({id:p.id,c:p.c,version:p.version,active:p.active,next:p.next,
  updated:p.updated,last:p.last||null,reason:p.reason,lastResult:p.lastResult||''});
const valid=(v:unknown)=>typeof v==='string'&&/^[a-f\d-]{32,64}$/.test(v)?v:invalid();
const own=(a:Owner,d:FirebaseFirestore.DocumentData|undefined)=>{
  if(!d||d.uid!==a.uid||d.scope!==a.scope)return deny();
  return d;
};
async function currentPlans(a:Owner){
  const rows=await a.tx.get(store('plans').where('uid','==',a.uid));
  return rows.docs.map(d=>d.data() as Plan).filter(p=>p.scope===a.scope&&p.rule===ruleVersion);
}
export async function dashboard(a:Owner,now:number){
  const plans=await currentPlans(a);
  const docs=await a.tx.get(store('results').where('scope','==',a.scope).orderBy('result.at','desc').limit(30));
  const results=docs.docs.map(doc=>own(a,doc.data())).filter(d=>d.expires>now)
    .map(d=>d.result).sort((x,y)=>y.at-x.at).slice(0,30);
  return {company:a.company.name,teams:a.teams,enabled:a.enabled,now,
    plans:plans.map(publicPlan).sort((x,y)=>y.updated-x.updated),results};
}
export async function prepare(a:Owner,input:any,now:number){
  const c=conditions(input.conditions,a.teams);
  const once=c.trigger==='once';
  guard(once||a.enabled,'자동 실행이 중지돼 있습니다. 이번 한 번만 실행할 수 있습니다.');
  const due=nextTime(c,now);
  const date=koreaDay(now,-1),target=koreaDay(due,-1);
  const data=await readDaily(a,c,date);
  const id=randomUUID(),expires=Math.min(now+600000,c.trigger==='changed'||once?Infinity:due);
  const view=snapshot(a,c,data,now);
  const existing=once?undefined:await a.tx.get(store('plans').doc(hash([a.scope,c.teamId,c.trigger])));
  const proof={uid:a.uid,scope:a.scope,c,due,stamp:data.stamp,date,expires,consumed:false,
    planVersion:existing?.get('version')||''};
  a.tx.create(store('reviews').doc(id),proof);
  return {id,c,due,target,now,expires,example:view};
}
async function record(a:Owner,result:ReturnType<typeof snapshot>,now:number){
  const ref=store('results').doc(result.id);
  const before=await a.tx.get(ref);
  if(before.exists&&before.get('expires')>now){
    own(a,before.data());
    return {resultId:ref.id,reused:true};
  }
  a.tx.set(ref,{uid:a.uid,scope:a.scope,result,expires:now+30*day});
  return {resultId:ref.id,reused:false};
}
export async function confirm(a:Owner,input:any,now:number){
  if(input.confirmed!==true)return invalid('확인이 필요합니다.');
  const ref=store('reviews').doc(valid(input.id));
  const proof=own(a,(await a.tx.get(ref)).data());
  if(proof.consumed)return proof.answer;
  const c=conditions(proof.c,a.teams);
  guard(proof.expires>now&&proof.date===koreaDay(now,-1),'확인 기한이 지났습니다. 다시 미리 보세요.');
  const data=await readDaily(a,c,proof.date);
  guard(data.stamp===proof.stamp,'배정표 또는 일보가 변경됐습니다. 새 결과를 확인하세요.');
  let answer:{resultId:string;reused:boolean}|{planId:string;reused:boolean};
  if(c.trigger==='once'){
    answer=await record(a,snapshot(a,c,data,now),now);
  }else{
    guard(a.enabled,'자동 실행이 중지돼 있습니다.');
    const plans=await currentPlans(a);
    const planId=hash([a.scope,c.teamId,c.trigger]);
    const prev=plans.find(p=>p.id===planId);
    if((prev?.version||'')!==proof.planVersion&&(!prev?.active||hash(prev.c)!==hash(c)))
      reject('aborted','예약 상태가 변경됐습니다. 새로고침 후 다시 확인하세요.');
    if(prev?.active){
      guard(hash(prev.c)===hash(c),'같은 팀과 주기의 예약이 있습니다. 기존 예약을 중지하고 다시 확인해 주세요.');
      answer={planId,reused:true};
    }else{
      guard(!!prev||plans.length<12,'예약은 12개까지 보관합니다. 이전 예약을 삭제하세요.');
      const next=c.trigger==='changed'?nextTime(c,now):proof.due;
      const plan:Plan={id:planId,uid:a.uid,scope:a.scope,rule:ruleVersion,c,active:true,
        next,updated:now,version:randomUUID(),reason:'',stamp:c.trigger==='changed'?data.stamp:''};
      a.tx.set(store('plans').doc(planId),plan);
      answer={planId,reused:false};
    }
  }
  a.tx.update(ref,{consumed:true,answer});
  return answer;
}
export async function manage(a:Owner,input:any,now:number){
  const ref=store('plans').doc(valid(input.id));
  const plan=own(a,(await a.tx.get(ref)).data());
  if(input.version!==plan.version)reject('aborted','다른 창에서 예약이 바뀌었습니다. 새로고침해 주세요.');
  if(input.action==='remove'){
    guard(input.confirmed===true,'삭제 확인이 필요합니다.');
    a.tx.delete(ref);
  }else{
    a.tx.update(ref,{active:false,reason:'직접 중지',next:0,version:randomUUID(),updated:now});
  }
  return {ok:true};
}
export async function compare(a:Owner,input:any,now:number){
  const saved=own(a,(await a.tx.get(store('results').doc(valid(input.id)))).data());
  guard(saved.expires>now,'결과 보관 기한이 지났습니다.');
  const {teamId,date,draft,stamp}=saved.result;
  const c=conditions({trigger:'once',time:'',teamId,draft},a.teams);
  const current=await readDaily(a,c,date);
  const prior=await readDaily(a,c,previousWeek(date));
  return {at:now,current,prior,changed:current.stamp!==stamp};
}

// The evidence, scheduled run and next due time share one transaction, even across two scheduler instances.
async function processPlan(doc:FirebaseFirestore.QueryDocumentSnapshot,now:number){
  const original=doc.data() as Plan;
  const ref=doc.ref;
  const same=(p?:FirebaseFirestore.DocumentData)=>p&&p.active&&p.version===original.version&&p.next===original.next&&p.next<=now;
  try{
    await accountActive(original.uid);
    return await admin.firestore().runTransaction(async tx=>{
      const p=(await tx.get(ref)).data() as Plan;
      if(!same(p))return 'skipped';
      const a=await owner(tx,p.uid);
      if(!a.enabled||a.scope!==p.scope||p.rule!==ruleVersion)deny();
      const c=conditions(p.c,a.teams);
      const due=c.trigger==='changed'?now:p.next;
      const data=await readDaily(a,c,koreaDay(due,-1));
      const next=nextTime(c,now);
      if(c.trigger==='changed'&&p.stamp===data.stamp){
        tx.update(ref,{next});
        return 'unchanged';
      }
      const result=await record(a,snapshot(a,c,data,now),now);
      tx.update(ref,{last:now,lastResult:result.resultId,stamp:data.stamp,next,updated:now,
        reason:data.reason,version:randomUUID()});
      return result.reused?'reused':'processed';
    });
  }catch(e){
    if(!['permission-denied','failed-precondition','invalid-argument','auth/user-not-found','resource-exhausted'].includes(e?.code))throw e;
    await admin.firestore().runTransaction(async tx=>{
      if(same((await tx.get(ref)).data()))tx.update(ref,{active:false,next:0,version:randomUUID(),
        updated:now,reason:'권한·소속 또는 실행 조건 변경으로 중지'});
    });
    return 'paused';
  }
}
export async function sweepDailyRoutines(now=Date.now()){
  if(!inLab())return [];
  const docs=await store('plans').where('next','>',0).where('next','<=',now).orderBy('next').limit(80).get();
  const states:string[]=[];
  for(const doc of docs.docs){
    try{states.push(await processPlan(doc,now));}catch{states.push('retry');}
  }
  for(const key of ['reviews','results'] as const){
    const expired=await store(key).where('expires','<=',now).limit(150).get();
    if(!expired.empty){
      const batch=admin.firestore().batch();
      for(const row of expired.docs)batch.delete(row.ref,{lastUpdateTime:row.updateTime});
      await batch.commit();
    }
  }
  return states;
}
