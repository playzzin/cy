import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {invalid} from '../routines/logic';
import {reviewPriority} from '../reviewPriority';
import {Check,headings,tips} from './model';
import {deny,inLab,Owner,owner} from './store';
import {cancel,guide,confirm,desk,preview,receipt,undo} from './engine';
import * as consult from './consult';
import {reviewer} from './consultState';

const fields:Record<string,string[]>={list:['question'],preview:['conditions'],guide:['id'],
  consultInbox:[],consultPrepare:['conditions','previous','minutes'],consultSend:['id','confirmed'],consultDetail:['id'],
  consultAnswer:['id','confirmed','choice','evidence'],consultWithdraw:['id','confirmed'],consultReview:['id','previous'],
  cancel:['id'],confirm:['id','confirmed'],receipt:['id'],undo:['id']};
const rankChecks=(keys:Check[])=>reviewPriority('숙소 차량 카드 청구팀 변경 전',keys,headings,tips);
export async function handleBillingTransfer(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=rankChecks){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))
    return invalid('허용된 청구팀 변경 요청만 처리합니다.');
  const uid=await agentActor(ctx);
  if(uid===reviewer&&!['consultInbox','consultDetail','consultAnswer'].includes(action))return deny();
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'consultInbox':return run(a=>consult.inbox(a,clock()));
    case 'consultPrepare':return run(a=>consult.prepare(a,input,clock()));
    case 'consultSend':return run(a=>consult.send(a,input,clock()));
    case 'consultDetail':return run(a=>consult.detail(a,input.id,clock()));
    case 'consultAnswer':return run(a=>consult.answer(a,input,clock()));
    case 'consultWithdraw':return run(a=>consult.withdraw(a,input,clock()));
    case 'consultReview':return run(a=>consult.recheck(a,input,clock()));
    case 'list':return run(a=>desk(a,input.question));
    case 'preview':return run(a=>preview(a,input.conditions,clock()));
    case 'cancel':return run(a=>cancel(a,input.id,clock()));
    case 'confirm':{
      const reused=await run(a=>confirm(a,input,clock()));
      // A successful transaction alone is not evidence that the billing records and history still agree.
      await agentActor(ctx);
      return {...await run(a=>receipt(a,input.id)),reused};
    }
    case 'receipt':return run(a=>receipt(a,input.id));
    case 'undo':return run(a=>undo(a,input.id,clock()));
    case 'guide':{
      const keys=await run(a=>guide(a,input.id,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천 순서를 확인하지 못했습니다. 직접 변경안을 확인하세요.');
      await agentActor(ctx);
      await run(a=>guide(a,input.id,clock(),false));
      return (answer as Check[]).map(k=>({code:k,label:headings[k],text:tips[k]}));
    }
    default:return invalid();
  }
}
export const aiAgentBillingTransfer=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handleBillingTransfer(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','처리 상태를 확인하지 못했습니다. 변경 이력을 다시 조회하세요.');
    }
  }));
