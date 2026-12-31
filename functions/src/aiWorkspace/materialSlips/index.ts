import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {need} from '../operations/common';
import {materialLabEnabled} from './lab';
import {slipImage} from './samples';
import {readTicket} from './reader';
import {unreadable} from './comparison';
import {access,deny,invalid,limit,list,loadOrder,serialOf,Session} from './storage';
import {analyze,prepare,submit,verify} from './receiving';

const actions:Record<string,string[]>={
  list:[],issue:[],open:['serial'],read:['serial','mode'],preview:['id','lines'],
  confirm:['id','confirmed'],verify:['id']
};

export async function handleSlips(input:any,ctx:functions.https.CallableContext,reader=readTicket,clock=Date.now){
  if(!materialLabEnabled())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(actions,action)||
    Object.keys(input).some(k=>k!=='action'&&!actions[action].includes(k)))return invalid();
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Session)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await access(tx,uid)));
  switch(action){
    case 'list':return run(list);
    case 'issue':return run(a=>limit(a,clock(),'issue'));
    case 'open':{
      const {sheet}=await run(a=>loadOrder(a,serialOf(input.serial)));
      const image=await slipImage(sheet);
      return {...sheet,image};
    }
    case 'read':{
      const serial=serialOf(input.serial),mode=input.mode;
      if(mode==='source')return run(a=>analyze(a,serial,mode,[],clock()));
      if(mode!=='gemini')return invalid();
      const before=await run(async a=>{
        const {sheet}=await loadOrder(a,serial);
        await limit(a,clock(),'read');
        return {scope:a.scope,sheet};
      });
      // The only model input is an image rendered from this module's fixed practice sheet.
      const result=await reader(await slipImage(before.sheet));
      const uncertain=unreadable(before.sheet,result);
      need(uncertain!==null,'번호·현장·날짜 또는 행 수가 맞지 않습니다. 가상 원본으로 대조하세요.');
      await agentActor(ctx);
      return run(a=>a.scope===before.scope?analyze(a,serial,mode,uncertain,clock()):deny());
    }
    case 'preview':return run(a=>prepare(a,input,clock()));
    case 'confirm':{
      const id=await run(a=>submit(a,input,clock()));
      await agentActor(ctx);
      return run(a=>verify(a,id));
    }
    case 'verify':return run(a=>verify(a,input.id));
    default:return invalid();
  }
}
export const aiAgentMaterialSlips=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleSlips(input,context);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','입고 상태를 확인하지 못했습니다. 최근 입고 기록을 확인하세요.');
    }
  }));
