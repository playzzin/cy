import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reviewPriority} from '../reviewPriority';
import {reject} from '../intakeFields';
import {Check,headings,invalid,months,targetOf,teams,tips} from './model';
import {current,deny,inLab,Owner,owner} from './store';
import {cancel,confirm,guide,preview,receipt,restore} from './engine';

const fields:Record<string,string[]>={
  list:[],read:['month','teamKey'],preview:['month','teamKey','scope','expected','addition'],
  confirm:['id','confirmed','month','teamKey','expected','memo'],cancel:['id'],guide:['id'],receipt:['id'],restore:['id','confirmed'],
};
const rankChecks=(keys:Check[])=>reviewPriority('대납출력부 팀 청구메모 추가 전',keys,headings,tips);
export async function handleStatementMemo(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=rankChecks){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))
    return invalid();
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  const readBack=async()=>{
    await agentActor(ctx);
    return run(a=>receipt(a,input.id));
  };
  switch(action){
    case 'list': return run(async()=>({months,teams}));
    case 'read': return run(a=>current(a,targetOf(input)));
    case 'preview': return run(a=>preview(a,input,clock()));
    case 'cancel': return run(a=>cancel(a,input.id));
    case 'receipt': return readBack();
    case 'confirm': {
      const result=await run(a=>confirm(a,input,clock()));
      if(result.kind==='conflict')return result;
      return {...await readBack(),reused:result.reused};
    }
    case 'restore':
      await run(a=>restore(a,input));
      return readBack();
    case 'guide': {
      const keys=await run(a=>guide(a,input.id,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천 순서를 확인하지 못했습니다. 문구를 직접 확인하세요.');
      await agentActor(ctx);
      await run(a=>guide(a,input.id,clock(),false));
      return (answer as Check[]).map(code=>({code,label:headings[code],text:tips[code]}));
    }
    default:return invalid();
  }
}
export const aiAgentStatementMemo=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handleStatementMemo(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','처리 상태가 불확실합니다. 저장 기록을 다시 확인하세요.');
    }
  }));
