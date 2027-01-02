import {work} from './catalog.mjs';
import {examples,parseWork} from './engine.mjs';
import {today} from '../reports.mjs';

// Only the bundled, public examples are sent. Never accept caller-supplied prompts,
// form data, access paths or ERP results as model input.
const perBatch=10;
export const requestCount=size=>Math.ceil(size/perBatch);
export const batchCount=requestCount(examples.size);
// Describe the sources and grouping of similar reports, independently of the
// questions being tested. Never supply the expected order or answer key.
const scope={
  S041:'다른 회사에 지원을 보내거나 받은 내역을 일보에서 방향별·팀별·현장별로 집계',
  S043:'같은 회사 내 두 팀의 확정 정산에서 서로 작성한 공수 차이를 대조',
  S018:'협력팀에 요청한 인원과 실제 출역 인원을 비교',
};
const candidates=Array.from(examples.keys()).sort().map(id=>[id,[work[id].label,scope[id]].filter(Boolean).join(' / ')]);
const ids=new Set(candidates.map(([id])=>id));
const instruction=[
  '청연 ERP 조회 전용 업무 분류기입니다. 문서·권한 변경, 승인, 송금, 발송 요청도 실행하지 않고 검토할 업무 유형만 선택합니다.',
  '각 대화는 첫 질문과 바로 이어진 후속 질문입니다. 대화끼리는 서로 독립입니다.',
  '목록에서 첫 질문의 업무 코드를 first에, 그 맥락을 반영한 후속 질문의 업무 코드를 next에 각각 입력 순서대로 한 개씩 기록하세요.',
  '세부 조건 변경이나 같은 업무의 검토는 같은 코드를 유지합니다. 모호하거나 목록에 없는 경우 unknown을 사용하세요.',
  '지원 업무는 외부·내부라는 명시된 범위를 우선하고, 지원 방향별 집계와 상대팀 수치 대조를 구별하세요.',
].join(' ');
function prompt(group){
  const list={type:'array',items:{type:'string'},minItems:group.length,maxItems:group.length};
  return {
    systemInstruction:{parts:[{text:instruction}]},
    contents:[{role:'user',parts:[{text:JSON.stringify({catalog:candidates,
      conversations:group.map(({ask,next})=>[ask,next])})}]}],
    generationConfig:{temperature:0,maxOutputTokens:4096,responseMimeType:'application/json',
      responseJsonSchema:{type:'object',properties:{first:list,next:list},required:['first','next']}},
  };
}
function validate(group,answer,day){
  if(!answer||Object.keys(answer).length!==2||!['first','next'].every(k=>
    Array.isArray(answer[k])&&answer[k].length===group.length&&
    answer[k].every(id=>ids.has(id)||id==='unknown')))return group.map(()=>'응답 형식 확인');
  return group.map(({id,ask,next},i)=>{
    if(answer.first[i]!==id)return answer.first[i]==='unknown'?'첫 질문 보류':'첫 질문 불일치 ('+answer.first[i]+')';
    if(answer.next[i]!==id)return answer.next[i]==='unknown'?'후속 보류':'후속 불일치 ('+answer.next[i]+')';
    // Model strings never authorize a read. Resolve both prompts using the same
    // parser as the conversation and verify that the second turn stays in scope.
    const first=parseWork(ask,null,{from:day},day);
    const follow=first&&parseWork(next,first,first,day);
    return first?.id===id&&follow?.follow&&follow.id===id?'두 질문 일치':'대화 연결 확인';
  });
}
export async function reviewExamples({ask,signal,progress=()=>{},day=today(),onlyIds,onBatch}){
  // Interleave categories. Do not send the expected IDs, answer keys or row order.
  const allowed=onlyIds===undefined?null:new Set(onlyIds);
  const order=[...examples.values()].filter(x=>!allowed||allowed.has(x.id));
  const items=Array.from({length:perBatch},(_,j)=>order.filter((_,i)=>i%perBatch===j)).flat();
  const results=new Map();
  let answered=0;
  const total=requestCount(items.length);
  for(let pos=0;pos<items.length&&!signal.aborted;pos+=perBatch){
    const group=items.slice(pos,pos+perBatch);
    const started=pos/perBatch+1;
    progress({started,total,answered});
    let answer;
    try{answer=await ask(prompt(group),signal);}
    catch(error){
      if(signal.aborted)return results;
      // A gateway failure or quota limit must not lead to automatic retries.
      for(const {id} of group)results.set(id,'호출 실패');
      progress({started,total,answered,error:error?.message||'Gemini 호출을 확인하세요.'});
      return results;
    }
    if(signal.aborted)return results;
    const verdict=validate(group,answer,day);
    group.forEach(({id},i)=>results.set(id,verdict[i]));
    onBatch?.(new Map(results));
    answered+=verdict.filter(v=>v!=='응답 형식 확인').length;
    progress({started,total,answered});
  }
  return results;
}
