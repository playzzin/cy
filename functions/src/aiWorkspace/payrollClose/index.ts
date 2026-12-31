import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {guard,hash} from '../routines/storage';
import {invalid} from '../routines/logic';
import {reviewPriority} from '../reviewPriority';
import {advice,Code,groups,parse,sampleMonth} from './logic';
import {bucket,deny,inLab,Owner,owner,read} from './store';

const fields:Record<string,string[]>={list:[],parse:['question'],preview:['month','teamId'],source:['proof','issueId'],
  guide:['proof'],save:['proof','confirmed'],inspect:['id']};
const rankCategories=(keys:Code[])=>reviewPriority('급여 마감 전 누락 점검 시',keys,groups,advice);
const lifetime=10*60*1000;
type Snapshot=Awaited<ReturnType<typeof read>>;
function result(current:Snapshot,at:number){
  const {view,stamp}=current;
  const proof={id:hash([stamp,at]),month:view.month,teamId:view.teamId,at};
  return {view,proof,expires:at+lifetime};
}
async function recheck(a:Owner,proof:any,now:number){
  if(!proof||typeof proof.id!=='string'||!Number.isSafeInteger(proof.at)||
    Object.keys(proof).some(k=>!['id','month','teamId','at'].includes(k)))return invalid();
  guard(now>=proof.at&&now<proof.at+lifetime,'점검 시간이 지났습니다. 다시 점검하세요.');
  const current=await read(a,proof.month,proof.teamId);
  guard(proof.id===hash([current.stamp,proof.at]),'원장 또는 권한이 변경되었습니다. 다시 점검하세요.');
  return current;
}
async function list(a:Owner){
  const saved=a.canSave?await a.tx.get(bucket('reviews').where('scope','==',a.scope).limit(101)):null;
  const recent=(saved?.docs||[]).filter(d=>d.get('uid')===a.uid).map(d=>({
    id:d.id,month:d.get('month'),teamId:d.get('teamId'),at:d.get('at'),count:d.get('count')
  })).sort((x,y)=>y.at-x.at).slice(0,8);
  return {teams:a.teams,canSave:a.canSave,sampleMonth,recent};
}
async function save(a:Owner,input:any,now:number){
  if(!a.canSave)return deny();
  if(input.confirmed!==true)return invalid('보관 여부를 확인하세요.');
  const {view,stamp}=await recheck(a,input.proof,now);
  guard(view.people,'자료가 없는 월은 보관할 수 없습니다.');
  const id=hash([a.scope,view.month,view.teamId]);
  const ref=bucket('reviews').doc(id),old=await a.tx.get(ref);
  if(old.exists&&old.get('stamp')===stamp)return {id,at:old.get('at'),existing:true};
  // Only the last reference per month and team is kept, never wage rows or identifying details.
  a.tx.set(ref,{scope:a.scope,uid:a.uid,month:view.month,teamId:view.teamId,count:view.findings.length,at:now,stamp});
  return {id,at:now,existing:false};
}
async function inspect(a:Owner,id:unknown,now:number){
  if(!a.canSave)return deny();
  if(typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))return invalid();
  const d=await a.tx.get(bucket('reviews').doc(id));
  if(!d.exists||d.get('uid')!==a.uid||d.get('scope')!==a.scope)return deny();
  const current=await read(a,d.get('month'),d.get('teamId'));
  return {...result(current,now),changed:current.stamp!==d.get('stamp')};
}
async function source(a:Owner,input:any,now:number){
  const {issues}=await recheck(a,input.proof,now);
  const item=issues.find(i=>i.id===input.issueId);
  if(!item)return invalid('목록에서 확인할 항목을 선택해 주세요.');
  return {id:item.id,lines:item.lines,advice:advice[item.code]};
}
async function categories(a:Owner,proof:unknown,now:number,charge:boolean){
  const {view}=await recheck(a,proof,now);
  const keys=[...new Set(view.findings.map(f=>f.code))].sort();
  guard(keys.length,'추천할 확인 항목이 없습니다.');
  if(charge){
    const ref=bucket('limits').doc(hash(a.uid)),old=(await a.tx.get(ref)).data();
    const minute=Math.floor(now/60000),count=old?.minute===minute?old.count:0;
    if(count>=5)reject('resource-exhausted','잠시 뒤에 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  return keys;
}
export async function handlePayrollClose(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=rankCategories){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))return invalid();
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'list':return run(a=>list(a));
    case 'parse':return run(async a=>parse(input.question,a.teams,clock()));
    case 'preview':return run(async a=>result(await read(a,input.month,input.teamId),clock()));
    case 'source':return run(a=>source(a,input,clock()));
    case 'save':return run(a=>save(a,input,clock()));
    case 'inspect':return run(a=>inspect(a,input.id,clock()));
    case 'guide':{
      const keys=await run(a=>categories(a,input.proof,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천 순서를 확인하지 못했습니다. 기존 근거로 점검하세요.');
      await agentActor(ctx);
      await run(a=>categories(a,input.proof,clock(),false));
      return (answer as Code[]).map(k=>({code:k,text:advice[k]}));
    }
    default:return invalid();
  }
}
export const aiAgentPayrollClose=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handlePayrollClose(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','급여 원장을 점검하지 못했습니다. 다시 시도하세요.');
    }
  }));
