import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {guard,hash} from '../routines/storage';
import {invalid} from '../routines/logic';
import {reviewPriority} from '../reviewPriority';
import {Cause,interpret,sources} from './logic';
import {bucket,deny,inLab,Owner,owner} from './store';
import {confirm,inspect,list,manage,preview,recheck} from './engine';

const fields:Record<string,string[]>={list:[],parse:['question'],preview:['settings'],guide:['id'],confirm:['id','confirmed'],
  inspect:['id'],pause:['id','version'],remove:['id','version','confirmed']};
const advice:Record<Cause,string>={
  invoice:'원 계산서와 수정본의 발행일 및 합계 금액을 비교하세요.',
  credit:'마이너스 계산서의 감액 금액과 대상 원본 ID를 확인하세요.',
  cancel:'입금 취소 기록과 실제 입금 증빙을 함께 대조하세요.',
  link:'기존 계산서와 새로 연결된 계산서를 모두 확인하세요. 연결은 자동 변경되지 않습니다.',
  payment:'입금 금액과 반영 날짜가 기준일 안에 들어오는지 확인하세요.',
  missing:'누락된 로그와 원본 근거를 확보할 때까지 정정은 보류하세요.'
};
const rankCauses=(keys:Cause[])=>reviewPriority('미수금 잔액 변동 확인 시',keys,sources,advice);
async function categories(a:Owner,id:string,now:number,charge:boolean){
  const {view}=await recheck(a,id,now);
  const keys=[...new Set(view.findings.flatMap(f=>f.causes))].sort();
  guard(keys.length,'추천할 확인 항목이 없습니다.');
  if(charge){
    const ref=bucket('limits').doc(hash(a.uid)),old=(await a.tx.get(ref)).data();
    const minute=Math.floor(now/60000),count=old?.minute===minute?old.count:0;
    if(count>=5)reject('resource-exhausted','잠시 뒤에 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  return keys;
}
export async function handleBalance(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=rankCauses){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))return invalid();
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'list':return run(a=>list(a,clock()));
    case 'parse':return run(async a=>interpret(input.question,a.choices,clock()));
    case 'preview':return run(a=>preview(a,input,clock()));
    case 'confirm':return run(a=>confirm(a,input,clock()));
    case 'pause':case 'remove':return run(a=>manage(a,input,clock()));
    case 'inspect':return run(a=>inspect(a,input.id,clock()));
    case 'guide':{
      const keys=await run(a=>categories(a,input.id,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천 순서를 확인하지 못했습니다. 기존 근거로 점검하세요.');
      await agentActor(ctx);
      await run(a=>categories(a,input.id,clock(),false));
      return (answer as Cause[]).map(k=>({code:k,text:advice[k]}));
    }
    default:return invalid();
  }
}
export const aiAgentBalanceWatch=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handleBalance(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','잔액 변동을 확인하지 못했습니다. 내 작업함을 확인하세요.');
    }
  }));
