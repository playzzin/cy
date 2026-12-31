import type {Report,Values} from './operations';

export const reviewKinds=['bankCheck','accountReview','invoiceCheck','messageDraft','schedule'] as const;
export type ReviewPage=typeof reviewKinds[number]|'catalog';
export type ReviewKind=Exclude<ReviewPage,'catalog'|'schedule'>;
export const reviewNames={
  bankCheck:'이체 전 계좌 점검',accountReview:'작업자 계정 연결 검토',invoiceCheck:'계산서 발행 전 확인',
  messageDraft:'거래처 안내문 준비',schedule:'읽기 보고서 예약'
};
export const destinations={
  bankCheck:['은행용 화면','/payroll/bank-transfer'],
  accountReview:['계정 승인 화면','/manpower/team-account-approvals'],
  invoiceCheck:['계산서 검토 화면','/payroll/taxinvoice/issue'],
  messageDraft:['메시지 작성 화면','/messages/compose']
};
export const tasks={
  bankCheck:'저장된 급여에서 계좌 정보 누락과 지급 원본 오류를 확인합니다.',
  accountReview:'내가 팀장으로 연결된 팀의 검토 대기 신청을 확인합니다.',
  invoiceCheck:'사업자와 공급가액을 대조하고 중복 발행 위험을 확인합니다.',
  messageDraft:'Gemini로 안내문을 작성하고 ERP 수신자 한 명에게 보낼 내용을 검토합니다.',
  schedule:'내 저장 분석의 첫 실행 시각을 확인하고 예약하거나 중지합니다.'
};
export const readReviewPage=():ReviewPage|undefined=>{
  const v=new URLSearchParams(window.location.search).get('review');
  return v==='catalog'?'catalog':reviewKinds.find(k=>k===v);
};
export function reviewIntent(q:string):ReviewPage|undefined{
  const input=q.replace(/\s+/g,'');
  if(/(정기보고|보고서?예약|예약.*보고)/.test(input))return 'schedule';
  if(/(송금|이체).*(점검|전확인|누락|계좌|준비)|계좌.*(송금전|이체전)/.test(input))return 'bankCheck';
  if(/계정.*(연결|승인|대기|신청)/.test(input))return 'accountReview';
  if(/계산서.*(발행|상태|중복|확인)/.test(input))return 'invoiceCheck';
  if(!/미제출/.test(input)&&/(거래처.*안내|메시지.*(작성|초안|준비)|안내문.*(준비|작성))/.test(input))return 'messageDraft';
  return undefined;
}
export type CheckResult=Report&{proof:string;nextCursor?:string|null};
export const requestReview=async<T>(kind:ReviewKind,action:'options'|'check'|'draft'|'verify',data:Values,proof?:string)=>{
  const {callAgent}=await import('./AgentAccess');
  return callAgent<T>({kind,action,data,...(proof?{proof}:{})},'aiAgentReviews');
};

// Keep the body and IDs in the current SPA only. Never put them in URLs, history state or storage.
type Transfer={kind:ReviewKind;data:Values;proof:string;expires:number;id:string};
let handoff:Transfer|undefined;
let expiry:ReturnType<typeof setTimeout>|undefined;
export const clearReview=()=>{handoff=undefined;clearTimeout(expiry);};
export function stageReview(kind:ReviewKind,data:Values,proof:string){
  clearReview();
  const id=crypto.randomUUID();
  handoff={kind,data:{...data},proof,expires:Date.now()+300000,id};
  expiry=setTimeout(clearReview,300000);
  return destinations[kind][1]+'?agentReview='+id;
}
export function readHandoff(kind:ReviewKind,id:string){
  return handoff?.kind===kind&&handoff.id===id&&handoff.expires>Date.now()?handoff:undefined;
}
