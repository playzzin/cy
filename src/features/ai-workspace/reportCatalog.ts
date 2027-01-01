// Mirrored from the server allowlist. scripts/test-agent-menu-reports.cjs checks parity.
export const library=[
  {key:'daily',title:'확정 일보',group:'일보·배정',feature:'dispatch',paths:['/reports/daily','/reports/daily-v2','/reports/daily?tab=list','/reports/daily?tab=list-v2','/reports/daily?tab=lookup','/office/daily-review'],alias:'일보목록|확정일보|일보조회|출력일보'},
  {key:'team',title:'팀별 출력',group:'일보·배정',feature:'dispatch',paths:['/reports/team-personnel-status'],alias:'팀별출력|팀별공수|팀별인원|팀별인력|팀별일보'},
  {key:'site',title:'현장별 출력',group:'일보·배정',feature:'dispatch',paths:['/reports/statistics'],alias:'현장별출력|현장별공수|현장별일보|출력통계'},
  {key:'calendar',title:'확정 배정',group:'일보·배정',feature:'dispatch',paths:['/assignment/schedule-confirmation','/assignment/field-schedule','/assignment/team-assignment','/assignment/site-assignment'],alias:'배정현황|확정배정|현장일정|확정일정|일정확정'},
  {key:'external',title:'외부지원 간 곳',group:'지원 내역',feature:'monthlySupport',paths:['/payroll/support-team'],alias:'외부지원간곳|외부지원나간곳'},
  {key:'incoming',title:'외부지원 온 곳',group:'지원 내역',feature:'monthlySupport',paths:['/payroll/support-team-incoming'],alias:'외부지원온곳|외부지원받은곳'},
  {key:'internalOut',title:'내부지원 간 곳',group:'지원 내역',feature:'monthlySupport',paths:['/payroll/support-team-internal'],alias:'내부지원간곳|내부지원나간곳'},
  {key:'internalIn',title:'내부지원 온 곳',group:'지원 내역',feature:'monthlySupport',paths:['/payroll/support-team-internal-incoming'],alias:'내부지원온곳|내부지원받은곳'},
  {key:'room',title:'숙소 청구',group:'팀별 청구',feature:'billingTransfer',paths:['/support/accommodation'],alias:'숙소청구|숙소비내역'},
  {key:'vehicle',title:'차량 청구',group:'팀별 청구',feature:'billingTransfer',paths:['/support/vehicles'],alias:'차량청구|차량비내역'},
  {key:'card',title:'카드 청구',group:'팀별 청구',feature:'billingTransfer',paths:['/support/cards'],alias:'카드청구|카드비내역'},
  {key:'materials',title:'자재 목록',group:'자재',feature:'material',paths:['/materials/master'],alias:'자재목록|자재명단|자재마스터',
   editor:{collection:'materials',key:'규격',props:{품명:'itemName',분류:'category',단위:'unit',규격:'spec'},actions:['query','add','edit','review','readback'],columns:['품명','규격','단위','구분']}},
  {key:'directory',title:'현장 목록',group:'기준 정보',feature:'dispatch',paths:['/jeonkuk/site-registration'],alias:'현장목록|현장명단|현장리스트|현장대장|현장일람',
   editor:{collection:'sites',key:'현장명',props:{현장명:'name',현장주소:'address'},actions:['query','add','review','readback'],columns:['현장명','상태']}},
  {key:'inbound',title:'자재 입고',group:'자재',feature:'material',paths:['/materials/inbound'],alias:'자재입고'},
  {key:'outbound',title:'자재 출고',group:'자재',feature:'material',paths:['/materials/outbound'],alias:'자재출고'},
  {key:'trades',title:'자재 입출고',group:'자재',feature:'material',paths:['/materials/transactions','/materials'],alias:'자재입출고|자재거래'},
  {key:'working',title:'재직증명서',group:'증명서',feature:'worker',paths:['/hr/certificate'],alias:'재직증명'},
  {key:'retired',title:'해촉증명서',group:'증명서',feature:'worker',paths:['/hr/termination-certificate'],alias:'해촉증명'},
  {key:'estimate',title:'기본 견적서',group:'견적·거래',feature:'estimateDiff',paths:['/estimate/manage','/estimate/list'],alias:'기본견적|견적서목록|견적목록|견적서'},
  {key:'detail',title:'상세 견적서',group:'견적·거래',feature:'estimateDiff',paths:['/estimate/detail-manage'],alias:'상세견적'},
  {key:'transaction',title:'거래명세표',group:'견적·거래',feature:'estimateDiff',paths:['/transaction/manage','/transaction/list'],alias:'거래명세표|거래명세서'},
] as const;
export type ReportDefinition=typeof library[number];
export const reportFor=(path:string)=>library.find(d=>(d.paths as readonly string[]).includes(path));
export const isHR=(key:string)=>key==='working'||key==='retired';
export const isDocument=(key:string)=>['estimate','detail','transaction'].includes(key);
export const samples=[
  '지난달 팀별 출력을 엑셀로 정리해줘',
  '지난달 현장별 공수를 PDF로 만들어줘',
  '지난달 숙소 청구 목록을 보여줘',
  '지난달 자재 입출고 목록을 엑셀로 만들어줘',
  '재직증명서를 PDF로 만들어줘',
  '견적서로 거래명세표 초안을 만들어줘'
];
export const compact=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[\s·]/g,'');
export function reportCommand(text:string){
  const q=compact(text);
  if(/["“”‘’'「」『』]|클릭|직접조작|이동|열어|보내|등록|수정|저장|발송|삭제|확정해|연결|고쳐|원본화면|누락|안내문|변경|사본|새로고침|비교|대조|뒤에|그리고|한뒤|하고|메일|카톡/.test(q))return false;
  if(/견적서.*거래명세(표|서)|재직증명|해촉증명/.test(q))return true;
  if(!/엑셀|pdf|xlsx|목록|보고서|출력통계|팀별출력|현장별출력/.test(q))return false;
  return library.some(d=>d.feature!=='monthlySupport'&&new RegExp(d.alias).test(q));
}
