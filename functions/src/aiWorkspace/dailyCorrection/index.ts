import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {invalid} from '../routines/logic';
import {reviewPriority} from '../reviewPriority';
import {Check,checklist,tips} from './logic';
import {deny,inLab,Owner,owner} from './store';
import {cancel,checks,confirm,open,preview,receipt,undo} from './engine';

const fields:Record<string,string[]>={list:['question'],preview:['reportId','version','edits'],guide:['id'],
  cancel:['id'],confirm:['id','confirmed'],receipt:['id'],undo:['id']};
const rankChecks=(keys:Check[])=>reviewPriority('선택한 일보 공수 정정 전',keys,checklist,tips);
export async function handleDailyCorrection(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=rankChecks){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))
    return invalid('허용된 일보 공수 정정 요청만 처리합니다.');
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'list':return run(a=>open(a,input.question));
    case 'preview':return run(a=>preview(a,input,clock()));
    case 'cancel':return run(a=>cancel(a,input.id));
    case 'confirm':{
      const reused=await run(a=>confirm(a,input,clock()));
      // A successful transaction alone is not evidence that the editor and counters still agree.
      await agentActor(ctx);
      return {...await run(a=>receipt(a,input.id)),reused};
    }
    case 'receipt':return run(a=>receipt(a,input.id));
    case 'undo':return run(a=>undo(a,input.id,clock()));
    case 'guide':{
      const keys=await run(a=>checks(a,input.id,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천 순서를 확인하지 못했습니다. 직접 변경안을 확인하세요.');
      await agentActor(ctx);
      await run(a=>checks(a,input.id,clock(),false));
      return (answer as Check[]).map(k=>({code:k,label:checklist[k],text:tips[k]}));
    }
    default:return invalid();
  }
}
export const aiAgentDailyCorrection=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handleDailyCorrection(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','처리 상태를 확인하지 못했습니다. 정정 이력을 다시 조회하세요.');
    }
  }));
