export const operationKinds = ['receivable','lodging','cardCheck','material','dispatch','dailyEdit','estimateDiff','planReview','declaration','wageSource'] as const;
export type Operation = typeof operationKinds[number];
export type Values = Record<string,string>;
export type Choice = {id:string;label:string;group?:string};
export type Choices = Record<string,Choice[]>;
export type Report = {
  title:string;note:string;metrics:[string,string][];columns:string[];rows:string[][];
  saved?:boolean;receipt?:string;
};
type Field = [string,string,('date'|'month'|'number'|'text'|'optional'|Choice[])?];
type Form = {group:string;description:string;path:string;fields:Field[];example:Values;preview?:boolean};
const pairs=(...items:string[][])=>items.map(([id,label])=>({id,label}));
const day:Field=['date','일자','date'],month:Field=['month','귀속 월','month'],site:Field=['site','현장'],
  worker:Field=['worker','작업자와 ID'],company:Field=['company','사업자'];
const siteExample={site:'p3-s1'},workerExample={worker:'p3-w',month:'2026-11'},companyExample={company:'p3-home'};
export const forms: Record<Operation,Form> = {
  receivable:{group:'매출·청구',description:'계산서와 입금, 취소를 따라가며 남은 잔액을 확인합니다.',path:'/payroll/workbook-ledger',
    fields:[['tenant','사업자',pairs(['cheongyeon','청연'],['dawon','다원'])],['partner','거래처'],['asOf','기준일','date']],
    example:{tenant:'cheongyeon',partner:'가상 미르상사',asOf:'2026-11-30'}},
  lodging:{group:'매출·청구',description:'적용일 전후에 바뀔 청구와 유지할 항목을 구분합니다.',path:'/support/accommodation',preview:true,
    fields:[['room','숙소'],['oldTeam','기존 팀'],['newTeam','새 팀'],['effective','적용 시작일','date'],['startMonth','조회 시작 월','month'],['endMonth','조회 종료 월','month']],
    example:{room:'p3-room',oldTeam:'p3-t1',newTeam:'p3-t2',effective:'2026-12-01',startMonth:'2026-11',endMonth:'2026-12'}},
  cardCheck:{group:'매출·청구',description:'승인과 취소를 짝지어 명세 순액과 청구액을 비교합니다.',path:'/support/card-audit',
    fields:[company,['card','카드 끝 4자리'],month],example:{...companyExample,card:'p3-card',month:'2026-11'}},
  material:{group:'현장·자재',description:'현재 재고와 반영 후 수량을 먼저 확인한 뒤 한 건씩 승인합니다.',path:'/materials/inbound',
    fields:[['direction','거래 구분',pairs(['inbound','입고'],['outbound','출고'])],site,['product','품목 · 규격 · 단위'],day,
      ['quantity','수량','number'],['price','입고 단가 (원)','number'],['tradeId','거래 ID','text']],
    example:{direction:'inbound',...siteExample,product:'p3-p',date:'2026-11-30',quantity:'5',price:'1200'}},
  dispatch:{group:'현장·자재',description:'다른 현장의 배정을 유지하고 선택한 배정만 미리 봅니다.',path:'/assignment/field-schedule',preview:true,
    fields:[['board','일정',pairs(['confirmed','확정 일정'],['planned','배정 계획'])],['from','시작일','date'],['to','종료일','date'],
      site,['support','지원팀'],['change','변경',pairs(['add','추가'],['remove','제외'])],['assignment','배정 ID (선택)','optional']],
    example:{...siteExample,board:'confirmed',change:'remove',support:'p3-help',from:'2026-10-15',to:'2026-10-15'}},
  dailyEdit:{group:'현장·자재',description:'마감 여부를 확인하고 한 행을 바꾼 합계를 미리 봅니다.',path:'/reports/daily',preview:true,
    fields:[day,['report','일보'],['index','작업자 행'],['manDay','변경 공수','number'],['price','변경 단가 (비우면 유지)','number']],
    example:{date:'2026-10-15',report:'p3-draft',index:'0',manDay:'1.5',price:''}},
  estimateDiff:{group:'견적·시공',description:'공급자와 품목, 세액, 합계의 차이를 나란히 확인합니다.',path:'/estimate/manage',
    fields:[['estimate','견적서'],['base','기준본'],['snapshot','비교 대상']],example:{estimate:'p3-e',base:'v1',snapshot:'current'}},
  planReview:{group:'견적·시공',description:'현재 도면과 이전 검토본의 남은 의견을 나눠 봅니다.',path:'/construction-plan-approvals',
    fields:[site,['plan','시공계획서'],['package','검토본']],example:{...siteExample,plan:'p3-plan',package:'rev2'}},
  declaration:{group:'신고·급여',description:'수기 입력, 지급 구분, 퇴사월을 확인해 신고 누락을 점검합니다.',path:'/manpower/freelancer',
    fields:[worker,['team','귀속 팀'],month,['mode','지급 구분',pairs(['all','전체'],['corporate','전체 법인 포함'],['labor','전체 노무 포함'])]],
    example:{...workerExample,team:'p3-t1',mode:'all'}},
  wageSource:{group:'신고·급여',description:'월별 초안과 확정 원장의 실제 공제액을 대조합니다.',path:'/payroll/monthly-wage',
    fields:[company,worker,month],example:{...companyExample,...workerExample}}
};
export const isLab=process.env.NODE_ENV==='development' && process.env.REACT_APP_AGENT_LAB==='true' &&
  process.env.REACT_APP_USE_EMULATORS==='true' && ['localhost','127.0.0.1'].includes(window.location.hostname);
export function defaults(kind:Operation,sample=isLab):Values{
  const today=new Date(Date.now()+9*3600000).toISOString().slice(0,10);
  const values:Values={};
  for(const [name,,type] of forms[kind].fields){
    values[name]=type==='date'?today:type==='month'?today.slice(0,7):Array.isArray(type)?type[0].id:'';
  }
  if(sample) Object.assign(values,forms[kind].example);
  if(kind==='material')values.tradeId='erp-'+crypto.randomUUID();
  return values;
}
