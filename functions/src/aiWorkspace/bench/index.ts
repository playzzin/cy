import * as admin from 'firebase-admin';
import {randomUUID} from 'node:crypto';
import {inLab} from '../monthlySupport/access';
import {changed,check,dayAt,denied,invalid} from '../menuReports/table';
import {hash} from '../routines/storage';
import type {Grant} from '../agentLoop/plan';
import {Data,Fields,ids,Plan,Tasks,plus} from './model';
import {registry} from './registry';
import {practiceScans} from './practiceScans';
import {photoSources} from './photoSources';
import {drawingSources} from './drawingSources';
import {checkedOriginal,practiceOriginal} from './issued';

import {operations} from './operations';
import {accounting} from './accounting';
import {payroll} from './payroll';
import {desk} from './desk';
import {sales} from './sales';
import {records} from './records';
import {diagnostics} from './diagnostics';
const tasks:Tasks={...registry,...diagnostics,...records,...sales,...desk,...payroll,...accounting,...operations};
export const sourceName=(job:string)=>tasks[job]?.space||(Object.hasOwn(registry,job)?'registry':Object.hasOwn(operations,job)?'operations':Object.hasOwn(accounting,job)?'accounting':Object.hasOwn(payroll,job)?'payroll':Object.hasOwn(desk,job)?'desk':Object.hasOwn(sales,job)?'sales':Object.hasOwn(records,job)?'records':Object.hasOwn(diagnostics,job)?'diagnostics':job);
type Tx=FirebaseFirestore.Transaction;
type Request=Record<string,unknown>;
const token=(id:unknown):id is string=>typeof id==='string'&&/^[a-f0-9-]{36}$/.test(id);
function checkForm(plan:Plan,f:Fields):void{
  const controls=plan.controls||[];
  for(const [k,v] of Object.entries(f)){
    const c=controls.find(o=>o.key===k);
    if(!c||typeof v!=='string'||!v||v.length>180||/[<>]/.test(v))return invalid();
    if(c.options){
      const list=ids(v);
      if(new Set(list).size!==list.length||!c.multi&&list.length!==1||list.some(id=>!c.options?.some(([key])=>id===key)))return invalid();
    }
  }
}
// Firestore is free to reorder map keys on read. Array order remains significant.
const canon=(value:unknown):unknown=>Array.isArray(value)?value.map(canon):value&&typeof value==='object'?
  Object.fromEntries(Object.entries(value).sort(([a],[b])=>a.localeCompare(b,'en')).map(([k,v])=>[k,canon(v)])):value;
const proof=(data:Data,fields:Fields,narrow:boolean,plan:Plan)=>hash(canon([data,fields,narrow,plan]));
const same=(a:unknown,b:unknown)=>hash(canon(a))===hash(canon(b));
function writePlan(data:Data,change:NonNullable<Plan['change']>){
  const {table,rows,replace}=change;
  if(!Array.isArray(data[table])||!rows.length||new Set(rows.map(r=>r.id)).size!==rows.length)return invalid();
  const current=data[table];
  if(current.some(r=>!r.id)||new Set(current.map(r=>r.id)).size!==current.length)return invalid('원장 식별자가 중복되었거나 비어 있습니다. 원본을 구분한 뒤 다시 검토하세요.');
  if(rows.some(r=>!!replace!==current.some(c=>r.id===c.id)))return changed();
  return {...data,[table]:replace?current.map(r=>rows.find(n=>n.id===r.id)||r):current.concat(rows)};
}
const view=(plan:Plan)=>{const {change,pages,...visible}=plan;return {...visible,...(change?{approval:change.description}:{})};};
export async function bench(tx:Tx,uid:string,g:Grant,q:Request,now:number){
  if(!inLab()||uid!=='cy-agent-demo-dev')return denied();
  const {job,previous,action}=q;
  if(typeof job!=='string'||!Object.hasOwn(tasks,job))return invalid();
  const task=tasks[job],day=dayAt(now);
  if(task.access.some(key=>!g.routes[key])||task.write&&!g.save)return denied();
  const base=admin.firestore().doc('server_settings/ai_workspace');
  const src=base.collection('practice_sources').doc(uid+'_'+sourceName(job)+(job==='S004'?'':'_'+day));
  const sessions=base.collection('practice_reviews');
  if(previous!==undefined&&!token(previous))return invalid();
  const old=token(previous)?sessions.doc(previous):null;
  const prior=old?(await tx.get(old)).data():null;
  if(old&&(!prior||prior.uid!==uid||prior.job!==job||prior.scope!==g.scope||prior.day!==day||prior.expires<=now))return changed();
  const snapshot=await tx.get(src);
  const data:Data=snapshot.exists?snapshot.get('data'):task.init(day,uid);
  const sourceRev=snapshot.exists?snapshot.get('revision'):1;
  if(snapshot.exists&&(snapshot.get('uid')!==uid||snapshot.get('company')!=='home'))return denied();
  const scans=await practiceScans(job);
  const original=job==='S079'&&data.drawings.some(d=>d.id==='D1'&&d.issued==='V1'&&d.allowed===1)
    ?checkedOriginal(await tx.get(practiceOriginal()),uid):undefined;
  const drawing=await drawingSources(tx,uid,job,data);
  const photos=await photoSources(tx,uid,job,data);
  const source=drawing||photos;
  const run=(f:Fields,narrow:boolean)=>{
    const asOf=new Date(now+32400000).toISOString().slice(0,16).replace('T',' ');
    const attached=scans.find(item=>item.id===f.attachment);
    const plan=task.run({day,uid,data:attached?{...data,...attached.read}:drawing?.data||data,f,narrow,asOf});
    if(scans.length){
      plan.controls=[{key:'attachment',title:'가상 원본',options:scans.map(s=>[s.id,s.label])},...plan.controls||[]];
      plan.note=(attached?attached.label+' · 고정 양식의 문자 모양 대조. ':'기본 예시 판독값 · 원본을 첨부해 다시 비교할 수 있습니다. ')+plan.note;
    }
    if(job==='S079'&&plan.file){
      check(plan.pages?.length===1&&original,'허용된 발행본을 한 건 선택하세요.');
      const issued=plan.pages[0].issued;
      check(issued&&issued.file===original.file&&issued.version===original.version,'발행 판본을 다시 확인하세요.');
      issued.digest=original.digest;
      issued.pages=original.pages;
    }
    if(source){
      plan.sources=source.visible(plan).map(({id,digest})=>({id,digest}));
      if(job==='S078'&&plan.change){
        plan.change.rows=plan.change.rows.map(r=>({...r,sourceDigest:plan.sources!.find(s=>s.id===r.source)!.digest}));
      }
    }
    checkForm(plan,f);
    if(plan.file&&!g.output)return denied();
    if(plan.change&&!task.write)return denied();
    if(plan.change)writePlan(data,plan.change);
    return plan;
  };
  if(prior?.receipt){
    if(action!=='agentBenchRead'&&!(action==='agentBenchApprove'&&q.confirmed===true))return changed();
    const r=prior.receipt;
    if(r.related&&r.related!==hash(canon(data.links)))return changed();
    if(job==='S078'&&r.rows.some((row:{source:string;sourceDigest:string})=>
      !photos?.media.some(m=>m.id===row.source&&m.digest===row.sourceDigest)))return changed();
    const saved=data[r.table];
    if(!saved||new Set(saved.map(x=>x.id)).size!==saved.length||!r.rows.every((row:{id:string})=>saved.some(x=>x.id===row.id&&same(row,x))))return changed();
    return {job,id:previous,day,revision:sourceRev,fields:prior.fields,plan:JSON.parse(prior.review),receipt:r.code,
      evidence:r.rows.map((r:{id:string})=>r.id),verified:action==='agentBenchRead'};
  }
  if(prior){
    if(!snapshot.exists||sourceRev!==prior.revision||proof(data,prior.fields,prior.narrow,run(prior.fields,prior.narrow))!==prior.proof)return changed();
  }
  if(action==='agentBenchFile'){
    if(!prior||!g.output)return denied();
    const plan=run(prior.fields,prior.narrow);
    if(!plan.file||!plan.rows.length)return invalid();
    // Raw bytes are attached only inside the file generator, never to a review or proof.
    if(plan.pages?.[0]?.issued&&original)plan.pages[0].issued.bytes=original.bytes;
    return {job,id:previous,day,revision:sourceRev,fields:prior.fields,plan};
  }
  if(action==='agentBenchApprove'){
    if(!prior||!old||!task.write||!g.save||q.confirmed!==true)return denied();
    const plan=run(prior.fields,prior.narrow);
    if(!plan.change)return invalid();
    const next=writePlan(data,plan.change);
    const receipt={code:randomUUID(),rows:plan.change.rows,table:plan.change.table,
      ...(job==='S063'?{related:hash(canon(next.links))}:{})};
    const review={title:plan.title,columns:plan.columns,rows:plan.rows,note:plan.change.description};
    tx.update(src,{revision:sourceRev+1,data:next});
    tx.update(old,{receipt,review:JSON.stringify(review)});
    return {job,id:previous,day,revision:sourceRev+1,fields:prior.fields,plan:review,receipt:receipt.code,verified:false};
  }
  if(action!=='agentBench'||q.confirmed!==undefined)return invalid();
  const fields:Fields={...prior?.fields};
  const narrow=!!prior?.narrow||q.refine===true;
  if(q.refine!==undefined&&(!old||q.refine!==true))return invalid();
  if(q.refine&&job==='S032'&&fields.source&&!run({},true).controls?.[0].options?.some(([k])=>k===fields.source))delete fields.source;
  if(q.refine&&job==='S035')fields.month=plus(day.slice(0,7)+'-01',32).slice(0,7);
  if(q.refine&&job==='S023'){
    const choice=data.candidates[1];
    if(!choice)return invalid();
    fields.person=choice.id;
  }
  if(q.field!==undefined||q.value!==undefined){
    if(!prior||typeof q.field!=='string'||typeof q.value!=='string'||!run(fields,narrow).controls?.some(c=>c.key===q.field))return invalid();
    if(['source','company','attachment'].includes(q.field))for(const key of Object.keys(fields)){
      if(key!=='attachment'||q.field==='attachment')delete fields[key];
    }
    if(q.field==='attachment'&&job==='S026'&&q.value.trim())fields.source='card1';
    if(q.field==='settlement')delete fields.memo;
    if(q.field==='slips')delete fields.sites;
    if(q.field==='line')delete fields.qty;
    if(q.value.trim())fields[q.field]=q.value.trim();else delete fields[q.field];
  }
  const plan=run(fields,narrow);
  check(plan.rows.length<=500);
  const ticket=sessions.doc(randomUUID()),expires=now+10*60000;
  if(!snapshot.exists)tx.create(src,{uid,company:'home',revision:1,data});
  if(old)tx.update(old,{expires:0});
  tx.create(ticket,{uid,day,job,scope:g.scope,revision:sourceRev,fields,narrow,proof:proof(data,fields,narrow,plan),
    expires,expireAt:admin.firestore.Timestamp.fromMillis(expires)});
  return {job,id:ticket.id,day,revision:sourceRev,fields,plan:view(plan),...(source?{previews:source.visible(plan)}:{}),...(scans.length?{scans:scans.map(({id,label,png})=>({id,label,png}))}:{})};
}
