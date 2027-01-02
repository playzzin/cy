// Model advice is limited to a permutation of an explicitly requested,
// locally authorized checklist. No identifiers, dates, amounts or chat text.
import {work,ledgers,permitted,reportSpec} from './catalog.mjs';

export const workflows={
  pay:{name:'급여 마감',items:['S053','S049','overlap','wages']},
  cost:{name:'팀 정산 검토',items:['S046','S033','S029','S032','expenseCopies','billCheck']},
  site:{name:'현장별 손익 검토',items:['S066','siteMargin','unclosed']},
  trade:{name:'견적·거래·청구 대조',items:['S068','chain','S066']},
  stock:{name:'자재 입출고와 반납',items:['S037','S040','inventory','late']},
  people:{name:'작업자 서류와 계정',items:['S091','documents']},
  brief:{name:'오늘의 업무 브리핑',items:['S005','S008','S029','S013','unclosed','overlap','late','S066']},
};
export const extraWork={
  billCheck:{label:'숙소·차량·경비 정산 공제',sources:['settlement','rooms','cars','expenses']},
  expenseCopies:{label:'경비 중복 후보',sources:['expenses']},
  overlap:{label:'같은 날 여러 출역',sources:['daily']},
  wages:{label:'급여와 가불 검토',sources:['daily','payroll','advances']},
  siteMargin:{label:'현장 매출·노무비·경비',sources:['income','daily','expenses']},
  unclosed:{label:'미확정 일보',sources:['daily']},
  inventory:{label:'자재 실사 대조',sources:['inbound','outbound']},
  late:{label:'반납 기한 경과',sources:['outbound']},
  chain:{label:'현장별 문서 연결',sources:['estimates','income','progress']},
  documents:{label:'작업자 제출서류',sources:['workers']},
};
export function stepSpec(id){return Object.hasOwn(extraWork,id)?extraWork[id]:work[id];}
export function workflowSpec(job,access){
  if(!job?.flow||!Object.hasOwn(workflows,job.flow))throw Error('plan');
  const flow=workflows[job.flow];
  if(job.id!==flow.items[0])throw Error('plan');
  const permittedItems=flow.items.filter(k=>stepSpec(k).sources.every(s=>permitted(access,s)));
  const expected=job.flow==='brief'?permittedItems:job.flow==='people'&&job.documentsOnly?['documents']:flow.items;
  if(!expected.length)throw Error('permission');
  const order=job.order||expected;
  if(!Array.isArray(order)||!order.length||order.length!==expected.length||new Set(order).size!==expected.length||
    order.some(k=>!expected.includes(k))||job.focus&&!order.includes(job.focus))throw Error('plan');
  const sources=[...new Set(order.flatMap(k=>stepSpec(k).sources))];
  return {label:job.documentsOnly?extraWork.documents.label:flow.name,order,sources,draft:false};
}
const marginSteps={revenue:'매출과 매입',expenses:'공제와 가산',cross:'급여·숙소·차량·경비 대조',rate:'정산 수익률',prior:'전월 대비',drivers:'주요 비용'};
export const stepLabel=k=>Object.hasOwn(marginSteps,k)?marginSteps[k]:stepSpec(k)?.label;
export function stepsFor(job,access){
  return job.flow?workflowSpec(job,access).order:job.portfolio&&job.mode==='sales'?['revenue']:job.portfolio?['revenue','expenses','cross','rate',...(job.compare?['prior']:[]),
    ...(job.mode==='why'||job.loss?['drivers']:[])]:[job.id];
}
export function planRequest(job,access){
  const spec=job.flow?workflowSpec(job,access):reportSpec(job.id,access,null,job);
  if(!job.flow&&!job.portfolio||!spec.sources.length||!spec.sources.every(k=>ledgers[k]&&permitted(access,k)))throw Error('permission');
  const steps=stepsFor(job,access);
  const goal=job.portfolio&&job.mode==='sales'?['팀별 매출']:job.portfolio?['팀별 정산',job.loss?'적자 팀':'수익률',job.compare?'전월 대비':'당월',job.mode==='why'?'비용 분석':'검토']: [spec.label];
  const body={
    systemInstruction:{parts:[{text:'청연 ERP 읽기 전용 분석 계획을 수립합니다. 목표에 맞춰 필수 점검의 코드를 모두 한 번씩 실행할 순서로 반환하세요. required의 code를 추가·생략·변경하지 마세요. 정산은 매출과 공제 확인, 교차 대조, 수익률 계산, 전월·비용 해석 순입니다. JSON 객체에 steps 배열 하나만 넣으세요.'}]},
    contents:[{role:'user',parts:[{text:JSON.stringify({goal,required:steps.map(code=>({code,name:stepLabel(code)}))})}]}],
    generationConfig:{temperature:0,maxOutputTokens:3000,responseMimeType:'application/json',
      responseJsonSchema:{type:'object',properties:{steps:{type:'array',items:{type:'string',enum:steps},minItems:steps.length,maxItems:steps.length}},required:['steps']}}
  };
  return {body,resolve(answer){
    const actual=answer?.steps;
    if(!Array.isArray(actual)||Object.keys(answer).length!==1||actual.length!==steps.length||new Set(actual).size!==steps.length||
      actual.some(k=>!steps.includes(k)))throw Error('plan');
    if(job.portfolio&&job.mode!=='sales'){
      // Revenue and expenses can be interchanged, but both precede reconciliation.
      if(actual.indexOf('cross')!==2||actual.indexOf('rate')!==3||
          !['revenue','expenses'].every(k=>actual.indexOf(k)<2))throw Error('plan');
    }
    return {...job,...(job.flow?{order:[...actual]}:{marginOrder:[...actual]}),planned:true};
  }};
}
export async function makePlan(job,access,ask,signal){
  const {body,resolve}=planRequest(job,access);
  const start=Date.now();
  if(signal.aborted)throw Error('cancelled');
  const answer=await ask(access.uid,body,signal);
  if(signal.aborted)throw Error('cancelled');
  const elapsed=Math.max(0,Date.now()-start);
  try{return {...resolve(answer),elapsed};}
  catch(error){
    // Discard the whole invalid suggestion. Only use the same, locally requested
    // checklist. A failed gateway call, denied access or cancellation never gets here.
    if(error.message!=='plan')throw error;
    const order=stepsFor(job,access);
    return {...job,...(job.flow?{order}:{marginOrder:order}),planned:false,localPlan:true,elapsed};
  }
}
