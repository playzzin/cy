import {trackedGeminiFetch} from '../geminiUsageLogging';
import {getServerGeminiSettings} from '../serverAiSettings';
import {geminiTextGenerationOptions} from '../geminiModelPolicy';
import {reject} from './intakeFields';

// Only static category codes and public definitions are sent. The model cannot add or remove checks.
export async function reviewPriority<K extends string>(subject:string,keys:K[],groups:Record<K,string>,advice:Record<K,string>){
  const {apiKey,model}=await getServerGeminiSettings();
  if(!apiKey)return reject('failed-precondition','Gemini 연결을 확인하세요. 점검 결과는 그대로 볼 수 있습니다.');
  try{
    const response=await trackedGeminiFetch('ai-workspace',fetch)('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},signal:AbortSignal.timeout(22000),
      body:JSON.stringify({contents:[{role:'user',parts:[{text:subject+' 담당자가 원인을 찾는 순서대로 점검 항목 코드를 정렬하세요. 선행 근거와 다른 계산에 영향을 주는 항목이 우선입니다. 각 코드를 한 번씩만 포함하세요. '+JSON.stringify(keys.map(k=>[k,groups[k],advice[k]]))}]}],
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
