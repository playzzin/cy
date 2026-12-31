import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {withGeminiUsageContext} from '../../geminiUsageLogging';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {invalid} from '../routines/logic';
import {guard,hash} from '../routines/storage';
import {context,deny,inLab,lab} from './access';
import {criteria,Month,report,sites,teams} from './ledger';
import {transcribe,transcript,validateVoice} from './voice';

const fields:Record<string,string[]>={
  desk:[],preview:['revision','filter'],verify:['revision','filter','proof','confirmed'],voice:['revision','audio','consent']
};
const stale=():never=>reject('aborted','원본이나 조회 권한이 변경됐습니다. 월·방향·팀·현장을 다시 확인하세요.');
export async function handleMonthlySupport(input:any,ctx:functions.https.CallableContext,clock=Date.now,recognize=transcribe){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(fields,action)||Object.keys(input).some(k=>k!=='action'&&!fields[action].includes(k)))
    return invalid('월별 지원 보고에서 허용된 조건만 입력하세요.');
  const uid=await agentActor(ctx);
  const run=<T>(fn:(scope:Awaited<ReturnType<typeof context>>,tx:FirebaseFirestore.Transaction)=>Promise<T>)=>
    admin.firestore().runTransaction(async tx=>{
      const a=await context(tx,uid,clock());
      if(action!=='desk'&&a.revision!==input.revision)return stale();
      return fn(a,tx);
    });
  if(action==='desk')return run(async a=>{
    const {months,company,anchor,revision,canExport,canVoice,canBank}=a;
    return {months,company,anchor,revision,canExport,canVoice,canBank,teams,sites};
  });
  if(action==='voice'){
    if(input.consent!==true)return invalid('녹음 내용을 확인하고 변환을 선택하세요.');
    const audio=validateVoice(input.audio);
    await run(async (a,tx)=>{
      if(!a.canVoice)deny();
      const ref=lab().collection('limits').doc(hash(uid)),previous=(await tx.get(ref)).data();
      const minute=Math.floor(clock()/60000),count=previous?.minute===minute?Number(previous.count):0;
      if(count>=5)reject('resource-exhausted','잠시 후 다시 시도하거나 직접 입력하세요.');
      tx.set(ref,{minute,count:count+1});
    });
    const value=await recognize(audio);
    await agentActor(ctx);
    return run(async a=>a.canVoice?{text:transcript(value)}:deny());
  }
  return run(async a=>{
    const filter=criteria(input.filter,a.months);
    if(filter.accounts&&!a.canBank)return deny();
    const doc=a.docs.find(d=>d.id===filter.month)!;
    const data=report(doc.data() as Month,filter);
    const proof=hash([a.revision,filter,data]);
    if(action==='verify'){
      if(!a.canExport)return deny();
      if(input.confirmed!==true||!data.count)return invalid('출력 내용을 확인하세요.');
      if(input.proof!==proof)return stale();
      return {proof};
    }
    guard(action==='preview','미리보기 작업을 선택하세요.');
    return {...data,filter,proof};
  });
}
export const aiAgentMonthlySupport=functions.runWith({timeoutSeconds:60,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handleMonthlySupport(input,ctx);}
    catch(e){
      if(e instanceof functions.https.HttpsError)throw e;
      throw new functions.https.HttpsError('internal','가상 지원 원본을 읽지 못했습니다. 다시 확인해 주세요.');
    }
  }));
