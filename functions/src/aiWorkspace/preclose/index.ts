import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';
import {trackedGeminiFetch,withGeminiUsageContext} from '../../geminiUsageLogging';
import {getServerGeminiSettings} from '../../serverAiSettings';
import {geminiTextGenerationOptions} from '../../geminiModelPolicy';
import {agentActor} from '../positionPolicy';
import {reject} from '../intakeFields';
import {guard,hash} from '../routines/storage';
import {invalid} from '../routines/logic';
import {interpret,monthPattern} from './calendar';
import {Group,groups} from './compare';
import {bucket,deny,inLab,Owner,owner,read} from './store';
import {confirm,inspect,list,manage,preview} from './engine';

const actions:Record<string,string[]>={list:[],preview:['settings'],parse:['question','month'],confirm:['id','confirmed'],
  inspect:['id'],guide:['id'],pause:['id','version'],remove:['id','version','confirmed']};
const advice:Record<Group,string>={
  work:'일보 구성과 공수를 먼저 맞춘 뒤 지원 노임과 지급 대상을 다시 확인하세요.',
  rate:'적용 월과 지원 방향을 확인하고 현장 단가부터 일괄 단가까지 대조하세요.',
  bill:'같은 청구가 두 번 연결되지 않았는지, 확정 이후 취소나 금액 수정이 있었는지 확인하세요.',
  pay:'급여에서 작업자별 지급 행과 귀속 월을 확인하세요. 실제 이체 내역은 담당자가 확인해야 합니다.',
  papers:'담당자에게 서류 접수 여부를 확인하세요. 접수 표시만으로 파일 내용을 판단할 수 없습니다.',
  source:'정산의 저장 시점과 원천 자료부터 복구한 다음 다시 점검하세요.'
};

// Only static category codes and public definitions are sent. The model cannot add or remove checks.
async function priority(keys:Group[]){
  const {apiKey,model}=await getServerGeminiSettings();
  if(!apiKey)return reject('failed-precondition','Gemini 연결을 확인하세요. 점검 결과는 그대로 볼 수 있습니다.');
  try{
    const response=await trackedGeminiFetch('ai-workspace',fetch)('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},signal:AbortSignal.timeout(22000),
      body:JSON.stringify({contents:[{role:'user',parts:[{text:'정산 마감 전 담당자가 원인을 찾는 순서대로 점검 항목 코드를 정렬하세요. 선행 근거와 다른 계산에 영향을 주는 항목이 우선입니다. 각 코드를 한 번씩만 포함하세요. '+JSON.stringify(keys.map(k=>[k,groups[k],advice[k]]))}]}],
        generationConfig:{...geminiTextGenerationOptions(model),maxOutputTokens:1800,responseMimeType:'application/json',
          responseJsonSchema:{type:'array',items:{type:'string',enum:keys},minItems:keys.length,maxItems:keys.length}}})
    });
    if(response.ok){
      const data=await response.json() as any;
      return JSON.parse(data.candidates[0].content.parts.filter((p:any)=>!p.thought).map((p:any)=>p.text).join(''));
    }
  }catch{/* Do not log the response. */}
  return reject('unavailable','추천 순서를 받지 못했습니다. 직접 점검할 수 있습니다.');
}
async function categories(a:Owner,id:string,now:number,charge:boolean){
  if(typeof id!=='string'||!/^[\da-f-]{36}$/.test(id))return invalid();
  const proof=(await a.tx.get(bucket('previews').doc(id))).data();
  if(!proof||a.uid!==proof.uid||a.scope!==proof.scope)return deny();
  guard(proof.expires>now,'확인 기한이 지났습니다. 새로 점검하세요.');
  const data=await read(a,proof.c.month,proof.c.teamId);
  guard(data.stamp===proof.stamp,'근거가 변경됐습니다. 새로 점검하세요.');
  const keys=[...new Set(data.changed.flatMap(t=>t.issues.map(i=>i.group)))].sort();
  guard(keys.length>0&&data.available,'추천할 점검 항목이 없습니다.');
  if(charge){
    const ref=bucket('limits').doc(hash(a.uid));
    const old=(await a.tx.get(ref)).data(),minute=Math.floor(now/60000);
    const count=old?.minute===minute?old.count:0;
    if(count>=5)reject('resource-exhausted','잠시 뒤에 추천을 다시 요청하세요.');
    a.tx.set(ref,{minute,count:count+1});
  }
  return keys;
}
export async function handlePreclose(input:any,ctx:functions.https.CallableContext,clock=Date.now,rank=priority){
  if(!inLab())return deny();
  const action=input?.action;
  if(typeof action!=='string'||!Object.hasOwn(actions,action)||Object.keys(input).some(k=>k!=='action'&&!actions[action].includes(k)))return invalid();
  const uid=await agentActor(ctx);
  const run=<T>(fn:(a:Owner)=>Promise<T>)=>admin.firestore().runTransaction(async tx=>fn(await owner(tx,uid)));
  switch(action){
    case 'list':return run(a=>list(a,clock()));
    case 'parse':return run(async a=>{
      if(typeof input.month!=='string'||!monthPattern.test(input.month))return invalid();
      return interpret(input.question,a.teams,input.month,clock());
    });
    case 'preview':return run(a=>preview(a,input,clock()));
    case 'confirm':return run(a=>confirm(a,input,clock()));
    case 'pause':case 'remove':return run(a=>manage(a,input,clock()));
    case 'inspect':return run(a=>inspect(a,input.id,clock()));
    case 'guide':{
      const keys=await run(a=>categories(a,input.id,clock(),true));
      const answer=await rank([...keys]);
      if(!Array.isArray(answer)||answer.length!==keys.length||!keys.every(k=>answer.includes(k)))
        return reject('unavailable','추천한 항목이 일치하지 않습니다. 기존 결과로 점검하세요.');
      await agentActor(ctx);
      await run(a=>categories(a,input.id,clock(),false));
      return (answer as Group[]).map(k=>({group:k,text:advice[k]}));
    }
    default:return invalid();
  }
}
export const aiAgentPreclose=functions.runWith({timeoutSeconds:90,memory:'512MB',maxInstances:3})
  .region('asia-northeast3').https.onCall(withGeminiUsageContext(async(input,ctx)=>{
    try{return await handlePreclose(input,ctx);}
    catch(error){
      if(error instanceof functions.https.HttpsError)throw error;
      throw new functions.https.HttpsError('internal','점검을 마치지 못했습니다. 내 작업함을 확인하세요.');
    }
  }));
