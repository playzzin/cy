import * as functions from 'firebase-functions/v1';
import * as admin from 'firebase-admin';
import {trackedGeminiFetch,withGeminiUsageContext} from '../../geminiUsageLogging';
import {getServerGeminiSettings} from '../../serverAiSettings';
import {geminiTextGenerationOptions} from '../../geminiModelPolicy';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {parseRoutine,invalid} from './logic';
import {deny,guard,hash,inLab,owner,Owner,store} from './storage';
import {compare,confirm,dashboard,manage,prepare} from './engine';
import {evaluateDaily} from './evaluation';
export {sweepDailyRoutines} from './engine';

const actions:Record<string,string[]>={
  list:[],parse:['question'],preview:['conditions'],confirm:['id','confirmed'],pause:['id','version'],
  remove:['id','version','confirmed'],compare:['id'],evaluate:[],rewrite:['id','draftId']
};
async function draft(a:Owner,input:any,charge:boolean,now:number){
  if(typeof input.id!=='string'||!/^[a-f\d]{64}$/.test(input.id)||typeof input.draftId!=='string')return invalid();
  const doc=(await a.tx.get(store('results').doc(input.id))).data();
  if(!doc||doc.scope!==a.scope||doc.uid!==a.uid||doc.expires<=now)return deny();
  const msg=doc.result.messages.find((m:any)=>m.id===input.draftId);
  if(!msg)return deny();
  const check=await compare(a,input,now);
  guard(!check.changed,'일보가 바뀌었습니다. 새로 실행한 뒤 문구를 준비하세요.');
  if(charge){
    const ref=store('limits').doc(hash(a.uid));
    const old=(await a.tx.get(ref)).data();
    const bucket=Math.floor(now/60000);
    const count=old?.bucket===bucket?old.count:0;
    if(count>=5)reject('resource-exhausted','잠시 뒤에 다시 요청해 주세요. 기존 초안도 사용할 수 있습니다.');
    a.tx.set(ref,{bucket,count:count+1});
  }
  return {text:msg.text,scope:a.scope};
}

// Gemini receives a fixed writing instruction only. Team, date and site are added locally.
async function closingLine(){
  const {apiKey,model}=await getServerGeminiSettings();
  if(!apiKey)return reject('failed-precondition','Gemini 설정을 확인하세요. 기존 초안은 그대로 사용할 수 있습니다.');
  try{
    const response=await trackedGeminiFetch('ai-workspace',fetch)('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},signal:AbortSignal.timeout(22000),
      body:JSON.stringify({contents:[{role:'user',parts:[{text:'업무 안내 마지막 문장 "작성 여부를 확인해 주시고 미제출 시 등록 부탁드립니다."를 친절한 한국어 한 문장으로 바꿔 주세요. 일보 제출 여부 확인과 미제출 시 등록 요청을 모두 넣으세요. 인사, 기한, 이모지, 숫자, 인명, 부연설명 없이 문장만 반환하세요.'}]}],
        generationConfig:{...geminiTextGenerationOptions(model),maxOutputTokens:1800}})
    });
    if(response.ok){
      const data=await response.json() as any;
      const line=String(data.candidates[0].content.parts.filter((p:any)=>!p.thought).map((p:any)=>p.text).join('')).trim();
      if(/^[가-힣 ,]{12,110}[.!]?$/.test(line)&&/확인/.test(line)&&/등록|제출/.test(line)&&
        !/완료|발송|지급|송금|기한|연락|계좌|승인|긴급|즉시|오늘까지|내일까지/.test(line))return line;
    }
  }catch{/* Never log document or model content. */}
  return reject('unavailable','문구를 확인할 수 없습니다. 기존 초안을 사용하거나 다시 시도하세요.');
}
export async function handleRoutines(input:any,context:functions.https.CallableContext,now=Date.now(),rewrite=closingLine){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(actions,action)||
    Object.keys(input).some(k=>k!=='action'&&!actions[action].includes(k)))return invalid();
  const uid=await agentActor(context);
  const db=admin.firestore();
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>db.runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'list':return run(a=>dashboard(a,now));
    case 'parse':return run(async a=>parseRoutine(input.question,a.teams));
    case 'preview':return run(a=>prepare(a,input,now));
    case 'confirm':return run(a=>confirm(a,input,now));
    case 'pause':case 'remove':return run(a=>manage(a,input,now));
    case 'compare':return run(a=>compare(a,input,now));
    case 'evaluate':await run(async()=>true);return evaluateDaily();
    case 'rewrite':{
      const before=await run(a=>draft(a,input,true,now));
      const line=await rewrite();
      await agentActor(context);
      const after=await run(a=>draft(a,input,false,Date.now()));
      if(after.scope!==before.scope||after.text!==before.text)return deny();
      return {text:after.text.replace(/작성 여부를 확인해 주시고 미제출 시 등록 부탁드립니다\.$/u,()=>line)};
    }
    default:return invalid();
  }
}
export const aiAgentRoutines=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3}).region('asia-northeast3')
  .https.onCall(withGeminiUsageContext(async(input,context)=>{
    try{return await handleRoutines(input,context);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','반복 업무를 확인하지 못했습니다. 내 작업함에서 결과를 다시 확인하세요.');
    }
  }));
