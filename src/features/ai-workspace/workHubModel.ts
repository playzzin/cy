import type {Feature} from './AgentAccess';
import type {Values} from './operations';

export type HubItem = {
  extent?:'read'|'draft'|'preview'|'apply'|'approve'|'confirm'|'handoff'|'schedule'|'reversible';
  id:string; feature:Feature; title:string; group:string; detail:string; mode:string; keywords:string; canResume:boolean;
};
export type SavedCondition={id:string; revision:string; updatedAt:number; expires:number};
export type HubState={
  items:HubItem[]; canKeep:boolean; pins:string[]; recent:string[]; drafts:SavedCondition[]; restored?:Values; restoredStamp?:string;
};
export const examples:Record<string,string>={
  A45:'내가 요청한 할 일 중 기한이 지난 건과 오늘 마감 건수를 확인해줘',
  A46:'내 스마트 메모에서 미완료 체크리스트 항목 수를 확인해줘',
  A01:'메뉴 찾기', A02:'급여 메뉴가 왜 안 보여요', A03:'지난달 현장별 공수와 일보 금액을 보여줘',
  A04:'어제 미제출 일보 확인', A05:'지난달 외부지원간곳 노무내역서', A06:'지난달 외부지원간곳 노무내역서 엑셀',
  A07:'지난달 확정 정산에 저장된 일보·지원비 근거를 점검해줘', A08:'내가 저장한 분석 목록 보여줘', A31:'내 Gemini 사용량',
};
export async function hubRequest<T=HubState>(action:string,data:object={}){
  const {callAgent}=await import('./AgentAccess');
  return callAgent<T>({...data,action},'aiAgentWorkHub');
}
export const describeError=(e:unknown)=>e instanceof Error?e.message:'업무를 다시 선택해 주세요.';
