import type {Feature} from './AgentAccess';
import type {Values} from './operations';

export type HubItem = {
  id:string; feature:Feature; title:string; group:string; detail:string; mode:string; keywords:string; canResume:boolean;
};
export type SavedCondition={id:string; revision:string; updatedAt:number; expires:number};
export type HubState={
  items:HubItem[]; canKeep:boolean; pins:string[]; recent:string[]; drafts:SavedCondition[]; restored?:Values; restoredStamp?:string;
};
export const workspaceUrl='/reports/ai-workspace?hub=';
export const path=workspaceUrl+'all';
export const areas:Record<string,string[]>={
  '/admin/menu-manager':['A02','A01'],
  '/admin/role-menu':['A02','A01'],
  '/reports/statistics':['A03','A04','A32'],
  '/reports/daily':['A04','A22','A40','A15','A35'],
  '/payroll/support-team':['A44','A05','A06','A07'],
  '/payroll/team-settlement':['A37','A07','A26','A19'],
  '/support/team-expense-requests':['A33','A10','A19'],
  '/manpower/team-worker-requests':['A34','A11','A12','A28'],
  '/payroll/advance-request':['A13','A14'],
  '/payroll/advance-payment':['A13','A26','A39'],
  '/payroll/daily-advance-workbook':['A42','A14','A13'],
  '/messages/compose':['A30','A15'],
  '/tools/excel-converter':['A16','A06'],
  '/payroll/workbook-ledger':['A38','A17','A29','A30'],
  '/support/accommodation':['A18','A41','A43','A07'],
  '/support/vehicles':['A41','A43','A07'],
  '/support/cards':['A41','A19','A43','A07'],
  '/support/card-audit':['A19','A41','A43','A07'],
  '/materials/inbound':['A36','A20','A16'],
  '/materials/outbound':['A20','A16'],
  '/assignment/field-schedule':['A21','A04','A22'],
  '/estimate/manage':['A23','A30'],
  '/construction-plan-approvals':['A24','A30'],
  '/manpower/freelancer':['A25','A26','A39'],
  '/payroll/monthly-wage':['A39','A26','A25','A27'],
  '/payroll/bank-transfer':['A27','A26'],
  '/manpower/team-account-approvals':['A28','A12'],
  '/payroll/taxinvoice/issue':['A29','A17','A30'],
  '/admin/gemini-usage-logs':['A31'],
};
export const examples:Record<string,string>={
  A01:'메뉴 찾기', A02:'급여 메뉴가 왜 안 보여요', A03:'지난달 현장별 공수와 일보 금액을 보여줘',
  A04:'어제 미제출 일보 확인', A05:'지난달 외부지원간곳 노무내역서', A06:'지난달 외부지원간곳 노무내역서 엑셀',
  A07:'지난달 확정 정산에 저장된 일보·지원비 근거를 점검해줘', A08:'내가 저장한 분석 목록 보여줘', A31:'내 Gemini 사용량',
};
export const compact=(v:string)=>v.toLowerCase().replace(/[\s·/.,?_-]+/g,'');
export function filterTasks(items:HubItem[],query:string,group:string,mode:string){
  const words=query.trim().split(/\s+/).map(compact).filter(Boolean);
  return items.filter(item=>{
    if(group&&item.group!==group)return false;
    if(mode&&item.mode!==mode)return false;
    const terms=compact([item.title,item.group,item.mode,item.keywords,item.detail,item.id].join(' '));
    return words.every(word=>terms.includes(word));
  });
}
export function selectTasks(items:HubItem[],ids:string[]){
  return ids.map(id=>items.find(t=>t.id===id)).filter((t):t is HubItem=>!!t);
}
export async function hubRequest<T=HubState>(action:string,data:object={}){
  const {callAgent}=await import('./AgentAccess');
  return callAgent<T>({...data,action},'aiAgentWorkHub');
}
export const describeError=(e:unknown)=>e instanceof Error?e.message:'업무를 다시 선택해 주세요.';
