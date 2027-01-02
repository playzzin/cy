import type {HubItem} from './workHubModel';

export type MenuLink={text:string;path:string;group?:string};
export type ScreenContext={path:string;showSource:(target:HTMLElement)=>void};
export const workspacePath='/reports/ai-workspace';
const compact=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[\s·./_-]+/g,'');

// Only sidebar routes, never a URL suggested by the model, a form value or a location parameter.
// The current query (which can contain a worker ID) is never copied to another window.
export function safeMenuPath(value:unknown):value is string{
  if(typeof value!=='string'||value.length>240||!/^\/[a-z0-9][a-z0-9_/-]*(?:\?[a-z0-9_-]+=[a-z0-9_-]+(?:&[a-z0-9_-]+=[a-z0-9_-]+)*)?$/i.test(value))return false;
  const [route,query]=value.split('?');
  if(route.includes('//'))return false;
  const keys=Array.from(new URLSearchParams(query).keys());
  return new Set(keys).size===keys.length&&keys.every(k=>['tab','newTab','mode','module','view','type','section'].includes(k));
}
export function visibleMenus(){
  const detail:MenuLink[]=[];
  window.dispatchEvent(new CustomEvent('cy-agent-visible-menu',{detail}));
  const paths=new Set<string>();
  return detail.filter(link=>{
    if(!link||typeof link.text!=='string'||!link.text.trim()||!safeMenuPath(link.path)||paths.has(link.path))return false;
    paths.add(link.path);return true;
  });
}
export function findCurrent(links:MenuLink[],path:string,search:string){
  const params=new URLSearchParams(search);
  return links.filter(link=>link.path.split('?')[0]===path.replace(/\/$/,''))
    .filter(link=>Array.from(new URLSearchParams(link.path.split('?')[1]).entries())
      .every(([key,value])=>key==='newTab'||params.get(key)===value))
    .sort((a,b)=>{
      const rank=(m:MenuLink)=>!m.path.includes('?')?0:
        m.path.endsWith('?newTab=1')&&params.get('newTab')!=='1'?-1:1;
      return rank(b)-rank(a);
    })[0];
}

// Associations only rank already-authorized server tools. They can neither grant access nor
// turn an arbitrary client route into a callable. Unmatched/custom pages retain on-screen checks.
const bindings:[RegExp,string][]=[
  [/^\/(?:dashboard\d*|office\/dashboard|reports\/ai-workspace)$/, 'A03 A04 A07 A08 A31 A32 A45 A46 A01 A02'],
  [/^\/(?:reports?\/(?:daily|list|statistics|labor-check|team-personnel)|assignment\/(?:daily-dispatch|schedule)|office\/daily-review|manpower\/(?:team-worker-daily-report|site-daily-report))/, 'A04 A15 A03 A22 A40 A35 A08 A32'],
  [/^\/(?:report\/|mass-upload|upload\/|tools\/excel|manual\/excel|admin\/excel)/,'A16'],
  [/^\/(?:assignment\/|manpower\/(?:team-management|site-|smart-site)|site\/management|jeonkuk\/support-assignment)/,'A21 A04 A15 A03'],
  [/^\/(?:database\/(?:manpower-db|worker-input|identity)|manpower\/(?:smart-registration|team-worker|summary)|upload\/worker|office\/worker-documents|jeonkuk\/worker-registration)/,'A12 A11 A34 A03'],
  [/^\/(?:manpower\/team-account|admin\/user-management|team\/requests|office\/request-center)/,'A28 A34 A33'],
  [/^\/manpower\/freelancer/,'A25 A39'],
  [/^\/payroll\/(?:support-|partner-support|labor-exchange|client-site)/,'A44 A05 A06 A03'],
  [/^\/(?:payroll\/team-settlement|office\/team-settlement|settlement\/alerts)/,'A07 A37 A03 A08'],
  [/^\/(?:payroll\/(?:advance|daily-advance)|planning\/advance)/,'A13 A42 A14 A39'],
  [/^\/(?:payroll\/(?:wage|monthly|daily-wage|statistics|labor-cost|tax-deductions|team-pay|office-staff|payslip)|office\/payroll|manpower\/team-worker-payslip)/,'A39 A26 A03 A27'],
  [/^\/(?:payroll\/(?:bank-|delegat|account-|sign-|cash-receipt)|database\/account|finance\/bank)/,'A27 A26'],
  [/^\/(?:payroll\/(?:taxinvoice|tax-invoice|workbook|partner-ledger|progress-claim|tax-affairs|corporate-tax)|transaction\/)/,'A17 A38 A29 A30'],
  [/^\/(?:support\/(?:expense|team-expense)|payroll\/field-buyback)/,'A10 A09 A33 A16'],
  [/^\/support\/accommodation/,'A18 A41 A43'],
  [/^\/support\/card/,'A19 A41 A43'],
  [/^\/support\/(?:vehicle|engine-oil|team-resource|status)/,'A41 A43'],
  [/^\/materials(?:\/|$)/,'A20 A36'],
  [/^\/estimate(?:\/|$)/,'A23'],
  [/^\/construction-plan/,'A24'],
  [/^\/(?:messages|payroll\/kakao|office\/communications|database\/(?:company-db|business-card))/,'A30'],
  [/^\/(?:admin\/(?:menu|role-menu|permission|agent)|manual$|system-management)/,'A01 A02'],
  [/^\/(?:admin\/(?:agent|gemini)|settings\/ai)/,'A31'],
  [/^\/todo$/,'A45'],
  [/^\/memos$/,'A46'],
];
export function relatedIds(path:string){
  const base=path.split('?')[0].replace(/\/$/,'');
  return Array.from(new Set(bindings.filter(([rule])=>rule.test(base)).flatMap(([,ids])=>ids.split(' '))));
}
export function menuMatches(link:MenuLink,search:string,tools:HubItem[]){
  const words=compact(search);
  return !words||compact((link.group||'')+link.text).includes(words)||tools.some(t=>compact(t.title+' '+t.keywords).includes(words));
}
export const extentLabel={
  read:'조회·점검',draft:'초안 작성',preview:'변경안만 비교',apply:'직접 신청',confirm:'확인 후 저장',
  approve:'직접 승인 후 등록',handoff:'원본 화면에서 처리',schedule:'직접 예약 관리',reversible:'승인 후 변경 · 복구 검토 가능',
};
const supportDirection:Record<string,string>={
  '/payroll/support-team':'외부지원간곳','/payroll/support-team-incoming':'외부지원 받은 곳',
  '/payroll/support-team-internal':'내부지원간곳','/payroll/support-team-internal-incoming':'내부지원 받은 곳'
};
export function requestFor(id:string,path:string){
  const base=path.split('?')[0];
  if(id==='A44')return '지난달 '+(supportDirection[base]||'외부지원간곳')+' 노무내역서를 조회해줘';
  if(id==='A07')return '지난달 1팀 확정 정산 근거를 대조해줘';
  if(id==='A04')return '어제 일보 누락을 확인해줘';
  if(id==='A15')return '어제 일보 누락 확인하고 팀별 안내문 작성해줘';
  if(id==='A17')return '2026-10-15 저장본과 2026-11-11 기준 미수금 재등장 원인을 추적해줘';
  return '';
}
// Resolve only an explicit "here" with a bounded subject. Never infer a date, team,
// amount or approval. All other requests go to the normal planner unchanged.
export function contextualRequest(value:string,path:string){
  const here=/^(?:여기서|여기에서|이\s*(?:메뉴|화면)에서|현재\s*(?:메뉴|화면)에서)\s*/;
  if(!here.test(value))return value;
  const rest=value.replace(here,'');
  const base=path.split('?')[0];
  if(!rest||/지원|정산|영수증|급여|등록|신청|삭제|변경|저장해둔|입력|승인|체크리스트|메모|일보|다른|아까|그중|이전|화면|표|필수|빈칸|찾아/.test(rest))return value;
  const direction=supportDirection[base];
  if(direction&&/엑셀|노무내역서|조회|보여/.test(rest))return direction+' 노무내역서 '+rest;
  if(base==='/payroll/team-settlement'&&/근거|대조|차이/.test(rest))return '확정 정산 '+rest;
  if(base==='/reports/daily'&&/미제출|누락/.test(rest))return '일보 '+rest;
  if(base==='/todo'&&/기한|마감|진행/.test(rest))return '내가 요청한 할 일 '+rest;
  if(base==='/memos'&&/체크|미완료/.test(rest))return '내 스마트 메모 '+rest;
  return value;
}
