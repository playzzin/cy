import {getServerGeminiSettings} from '../../serverAiSettings';
import {trackedGeminiFetch} from '../../geminiUsageLogging';
import {geminiTextGenerationOptions} from '../../geminiModelPolicy';
import {digest, reject} from '../intakeFields';
import {active, Data, need, Result, Row, Source, text} from '../operations/common';

const topics:Record<string,string>={
  invoice:'계산서 내역 검토 요청',schedule:'현장 일정 협의 요청',material:'자재 인수 내역 확인 요청',settlement:'정산 내역 확인 요청'
};
const tones:Record<string,string>={polite:'정중한 인사와 함께',short:'간결하게'};
export function draftPrompt(d:Data) {
  need(typeof d.topic==='string'&&typeof d.tone==='string'&&Object.hasOwn(topics,d.topic)&&Object.hasOwn(tones,d.tone),'안내 주제와 문체를 선택하세요.');
  return '거래처에 보낼 한국어 ERP 업무 안내문을 '+tones[d.tone]+' 3문장 이내로 작성한다. 주제는 '+topics[d.topic]+
    '. 검토와 회신만 요청한다. 기한을 정하거나 구체적인 회사, 개인 이름, 금액, 날짜, 링크, 연락처, 빈칸 기호를 넣지 않는다. 처리 또는 발송이 완료되었다고 쓰지 않는다.';
}
export async function composeDraft(data:Data){
  const prompt=draftPrompt(data);
  const {apiKey,model}=await getServerGeminiSettings();
  if(!apiKey)reject('failed-precondition','Gemini 연결을 확인하거나 직접 문안을 입력하세요.');
  try {
    const response=await trackedGeminiFetch('ai-workspace',fetch)('https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':apiKey},signal:AbortSignal.timeout(25000),
      body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{
        ...geminiTextGenerationOptions(model),maxOutputTokens:2500,responseMimeType:'application/json',
        responseJsonSchema:{type:'object',properties:{title:{type:'string'},body:{type:'string'}},required:['title','body']}
      }})
    });
    if(response.ok){
      const result=await response.json() as any;
      const item=JSON.parse(result.candidates[0].content.parts.filter((p:any)=>!p.thought).map((p:any)=>p.text).join(''));
      const title=text(item.title),body=text(item.body);
      if(title&&body&&title.length<=80&&body.length<=1800&&!/https?:|@|\d|\[|\]/i.test(title+body))return {title,body};
    }
  }catch{/* No provider payload or draft text in logs. */}
  reject('unavailable','문안 생성에 실패했습니다. 다시 요청하거나 직접 작성해 주세요.');
}
export const person=(r:Row)=>text(r.displayName)||text(r.name)||'사용자';
const eligible=(r:Row,uid:string)=>r.id!==uid && r.status==='active' && active(r);
export async function recipients(src:Source,actor:Row){
  const people=await src.list('users',[['status','==','active']],['displayName','name','status','isActive','department','deletedAt'],5000);
  return {sender:person(actor),recipients:people.filter(r=>eligible(r,actor.id)).map(r=>({
    id:r.id,label:[person(r),text(r.department),r.id.slice(-6)].filter(Boolean).join(' · ')
  })).sort((a,b)=>a.label.localeCompare(b.label,'ko'))};
}
export async function messageReview(src:Source,d:Data,actor:Row):Promise<Result>{
  const recipient=await src.get('users',d.recipient);
  need(eligible(recipient,actor.id),'활성 상태의 다른 ERP 수신자 한 명을 선택하세요.');
  const title=text(d.title),body=text(d.body);
  need(title&&title.length<=80&&body&&body.length<=1800&&!/[\r\n]/.test(title),'제목과 본문을 확인하세요.');
  const version=digest(JSON.stringify([title,body])).slice(0,10);
  return {title:'안내문 검토 · '+title,metrics:[['발신자',person(actor)],['수신자',person(recipient)+' · '+recipient.id.slice(-6)],['본문 버전',version]],
    columns:['대상','부서','전달 상태'],rows:[[person(recipient),text(recipient.department)||'미등록','미발송']],
    note:'ERP 메시지 작성 화면에서 수신자와 내용을 다시 확인합니다. 외부 문자·카카오톡은 발송하지 않습니다.'};
}
