import {previewSpec} from './previews.mjs';
import {workflowSpec} from './planner.mjs';
// A source is selected by the task registry, never by a model, attachment or user-supplied path.
// An ERP menu is necessary but never sufficient. Firestore/callables recheck the signed-in user.
const ledger = (name, collection, menus, filter = '', scoped = false) =>
  ({ name, collection, paths: menus.split(' ').map(x => '/' + x), filter, scoped });
const pay = 'payroll/monthly-wage payroll/monthly-wage-payment office/payroll-check';
const support = 'payroll/support-team payroll/partner-support-workers payroll/support-client-site payroll/support-claim payroll/partner-support-labor payroll/team-settlement';
const settle = 'payroll/team-settlement office/team-settlement office/team-settlement-management';
const roster = 'database/manpower-db manpower/team-worker-detail office/worker-documents';
const shifts = 'assignment/field-request assignment/field-schedule assignment/schedule-confirmation assignment/schedule-confirmation-board assignment/daily-dispatch';
const finance = 'payroll/workbook-ledger payroll/receivables payroll/taxinvoice/issue-list';
const catalog = 'admin/menu-manager admin/menu admin/menu-sync-tool';
const construction = 'construction-plans construction-plans/manage construction-plan-reviews construction-plan-exports construction-plan-approvals construction-plan-records';
const sites = 'site/management manpower/site-management manpower/smart-site-registration jeonkuk/site-registration';
const hr = 'database/account-management payroll/account-change-request office/request-center';
const requests = 'office/request-center support/team-expense-requests support/expense-claims';
const rooms = 'support/accommodation support/team-resource-detail';
const cars = 'support/vehicles support/team-resource-detail';
const estimate = 'estimate/list estimate/manage estimate/detail-manage';
const stock = 'materials/inventory materials/inventory-by-site materials/transactions materials/transactions-by-site-date';
export const ledgers = {
  daily: ledger('출역일보', 'daily_reports', 'reports/daily reports/daily-v2 office/daily-review manpower/site-daily-report manpower/team-worker-daily-report', 'date', true),
  workers: ledger('작업자', 'workers', roster + ' hr/termination-certificate payroll/delegation-letter payroll/delegation-letter-v2 payroll/bank-transfer', '', true),
  teams: ledger('팀', 'teams', 'database/team-db manpower/team-management jeonkuk/nationwide-partners ' + support + ' ' + settle + ' ' + shifts, '', true),
  sites: ledger('현장', 'sites', sites + ' ' + support + ' ' + shifts, '', true),
  companies: ledger('거래처', 'companies', 'database/company-db database/company-db-construction database/partner-photo-registration ' + support, '', true),
  usage: ledger('Gemini 사용 기록', 'listGeminiUsageLogs', 'admin/gemini-usage-logs', 'usage'),
  menus: ledger('통합 메뉴', 'settings', catalog, 'menus'),
  ownMenus: ledger('내 메뉴', '', '', 'own'),
  shifts: ledger('현장 요청', 'field_schedule_requests', shifts, 'date', true),
  boards: ledger('일정 확정', 'schedule_confirmation_boards', shifts, 'date', true),
  expenses: ledger('경비', 'team_expense_claims', requests, 'yearMonth', true),
  office: ledger('사무실 전표', 'office_transactions', 'office/management office/dashboard ' + settle, 'date', true),
  rooms: ledger('숙소 청구', 'accommodation_billing_documents', rooms, 'yearMonth', true),
  cars: ledger('차량 청구', 'vehicle_billing_documents', cars, 'yearMonth', true),
  roomLogs: ledger('숙소 이력', 'accommodation_billing_logs', 'support/accommodation/logs support/accommodation', 'monthLog'),
  carLogs: ledger('차량 이력', 'vehicle_billing_logs', 'support/vehicles/logs support/vehicles', 'monthLog'),
  cards: ledger('카드 사용', 'cardTransactions', 'support/cards support/card-audit support/team-resource-detail', 'yearMonth', true),
  vehicles: ledger('차량', 'vehicles', cars, '', true),
  advances: ledger('가불', 'advance_payments', 'payroll/advance-summary payroll/advance-payment ' + pay, 'yearMonth', true),
  income: ledger('대납·매입매출', 'sales_purchase_workbook_entries', finance + ' payroll/daily-advance-workbook', 'date'),
  settlement: ledger('팀 정산', 'system_configs', settle, 'settlement'),
  priorSettlement: ledger('전월 정산', 'system_configs', settle, 'settlement'),
  alerts: ledger('정산 점검', 'settlement_alert_states', settle + ' settlement/alerts', 'yearMonth'),
  payroll: ledger('월별 급여', 'monthly_payroll_settlements', pay, 'yearMonth'),
  freelancers: ledger('프리랜서', 'freelancers', 'manpower/freelancer payroll/freelancer payroll/freelancers database/freelancer-db payroll/freelancer-management'),
  freelancePay: ledger('프리랜서 지급', 'freelancerPayments', 'manpower/freelancer payroll/freelancer payroll/freelancers database/freelancer-db payroll/freelancer-management', 'year'),
  links: ledger('계정 연결', 'account_links', 'manpower/team-account-approvals account-links database/account-management admin/user-management'),
  applications: ledger('본인 가불 신청', 'advance_requests', 'payroll/advance-request office/request-center', 'mine'),
  tasks: ledger('내 할 일', 'tasks', 'tasks tasks/my todo task-management', 'assignee'),
  requested: ledger('내가 요청한 일', 'tasks', 'tasks tasks/my todo task-management', 'requester'),
  approvals: ledger('가불 접수', 'advance_requests', 'office/request-center', 'yearMonth'),
  fieldApprovals: ledger('휴무·현장 요청', 'field_schedule_requests', 'office/request-center', 'date'),
  memos: ledger('내 메모', 'smart_memos', 'memos smart-memo smart-memos', 'memoOwner'),
  cases: ledger('사건', 'incident_cases', 'hr/incident-cases', 'caseOwner'),
  welfare: ledger('복지 원장', 'welfare_ledger_transactions', 'admin/welfare-assets welfare welfare/admin welfare/ledger welfare/assets', 'welfare'),
  inbound: ledger('입고', 'materialInbounds', stock + ' materials/inbound', 'transactionDate', true),
  outbound: ledger('출고', 'materialOutbounds', stock + ' materials/outbound materials/outbound-certificate', 'transactionDate', true),
  estimates: ledger('견적', 'estimates', estimate),
  progress: ledger('기성 청구', 'progress_claims', 'payroll/progress-claims payroll/progress-claim-invoice', 'yearMonth'),
  invoices: ledger('세금계산서', 'tax_invoice_issues', 'payroll/taxinvoice/issue-list', 'yearMonth'),
  plans: ledger('시공계획', 'constructionPlans', construction),
  events: ledger('검토 이력', 'constructionPlans', construction, 'events'),
  photos: ledger('자재 사진', 'materialPhotoBatches', 'materials/inbound materials/outbound materials/transactions', 'transactionDate', true),
  homepage: ledger('홈페이지 요청', 'homepage_requests', 'homepage/requests homepage'),
  audit: ledger('권한 변경 이력', 'audit_logs', 'admin/permission-change-logs office/audit-log admin/activity-logs', 'permissionLog'),
  logs: ledger('시스템 기록', 'system_logs', 'admin/system-logs admin/logs database/logs admin/system-status', 'recent'),
  saved: ledger('내 분석 조건', '', '', 'history'),
  bank: ledger('계좌 변경 검토', '', hr, 'attachment'),
  docs: ledger('제출 서류', '', roster + ' ' + hr, 'attachment'),
  uploads: ledger('선택한 파일', '', '', 'local'),
  sealed: ledger('발행 문서', '', construction, 'attachment'),
};
const spec = (label, names, draft = false) => ({ label, sources: names ? names.split(' ') : [], draft });
export const work = {
  S010: spec('작업자별 중복 출역', 'daily'),
  S041: spec('외부지원 노무내역', 'daily teams sites companies'),
  S043: spec('내부지원 양쪽 대조', 'settlement'),
  S001: spec('저장한 분석 조건', 'saved'),
  S003: spec('이전 양식 보고서', 'saved'),
  S093: spec('Gemini 사용 분석', 'usage'),
  S089: spec('직책별 메뉴 차이', 'menus'),
  S081: spec('일보 양식 안내', 'ownMenus'),
  S082: spec('엑셀 열 연결', 'uploads'),
  S084: spec('중복·누락 행 점검', 'uploads'),
  S011: spec('출역표 일보 초안', 'uploads', true),
  S025: spec('비슷한 현장 찾기', 'sites'),
  S026: spec('거래처 등록안', 'companies uploads', true),
  S027: spec('회사별 신규 현장 검토', 'sites companies uploads', true),
  S021: spec('팀원 서류 누락', 'workers'),
  S022: spec('신분증·통장 대조', 'docs'),
  S023: spec('신규 작업자 동명이인', 'workers uploads', true),
  S013: spec('현장별 부족 인원', 'shifts boards'),
  S017: spec('지역별 지원 후보', 'shifts teams'),
  S014: spec('두 현장 배정안', 'shifts boards teams', true),
  S019: spec('모집공고와 지원 요청서', 'shifts', true),
  S018: spec('협력팀 요청과 출역', 'shifts daily'),
  S016: spec('휴무 일정 검토', 'shifts boards', true),
  S028: spec('현장 마감 점검', 'daily progress'),
  S029: spec('청구팀별 미승인 경비', 'expenses'),
  S032: spec('후청구와 전표', 'expenses office'),
  S033: spec('중복 청구 후보', 'rooms cars'),
  S036: spec('카드 취소와 증빙', 'cards'),
  S035: spec('차량 리스비 변경안', 'vehicles cars', true),
  S052: spec('팀별 대납', 'income'),
  S094: spec('월 청구 변경 순서', 'roomLogs carLogs'),
  S046: spec('정산과 사무실 대조', 'settlement office'),
  S048: spec('팀 마감 점검', 'settlement alerts'),
  S047: spec('확정 정산 메모안', 'settlement', true),
  S053: spec('급여 공수 차이', 'payroll daily'),
  S054: spec('프리랜서 신고 확인', 'freelancers freelancePay'),
  S049: spec('가불 과태료 대조', 'advances payroll'),
  S055: spec('건설사별 공제 집계', 'daily payroll'),
  S044: spec('지급 위임 전후', 'workers payroll'),
  S057: spec('위임장 누락', 'workers payroll'),
  S058: spec('지급 계좌 구분', 'workers payroll'),
  S024: spec('계좌 변경 신청 검토', 'bank'),
  S060: spec('계좌 변경 증빙 확인', 'bank'),
  S091: spec('작업자 계정 연결 검토', 'links'),
  S005: spec('오늘의 미결 업무', 'tasks requested'),
  S006: spec('내 신청 반려 사유', 'applications'),
  S008: spec('승인 대상 검토', 'approvals fieldApprovals'),
  S007: spec('미결 업무 인수인계', 'tasks requested'),
  S073: spec('주간 메모', 'memos'),
  S074: spec('메모에서 할 일 초안', 'memos', true),
  S075: spec('반려 안내문', 'applications', true),
  S004: spec('월요일 누락 보고안', 'boards daily', true),
  S069: spec('담당 사건 기한', 'cases'),
  S070: spec('해촉 증명서 초안', 'workers daily', true),
  S071: spec('직인 사용 전 확인', 'workers', true),
  S072: spec('복지 자산 비교', 'welfare uploads'),
  S037: spec('현장별 재고·미반납', 'inbound outbound'),
  S040: spec('현장별 출고 확인', 'outbound'),
  S065: spec('수량 변경 견적', 'estimates', true),
  S067: spec('견적 공급자 변경안', 'estimates', true),
  S068: spec('현장별 거래·견적 묶음', 'estimates'),
  S066: spec('기성·청구 차이', 'progress income'),
  S062: spec('취소 계산서 원거래', 'invoices'),
  S063: spec('매출 메모와 잔액', 'income', true),
  S077: spec('도면 버전 대조', 'plans'),
  S080: spec('수정 요청 반영분', 'plans'),
  S078: spec('사진 공정 분류안', 'photos', true),
  S079: spec('발행본과 검토 기록', 'plans sealed events'),
  S085: spec('회사소개 최근 변경', 'sites'),
  S086: spec('시공실적 수정안', 'sites', true),
  S087: spec('답변 기한 초과', 'homepage'),
  S088: spec('공개 자료 검토', 'sites', true),
  S090: spec('직책별 메뉴 변경 영향', 'menus uploads'),
  S092: spec('권한·도장 변경 사유', 'audit'),
  S095: spec('업로드·동기화 진단', 'logs'),
  S096: spec('개인정보 없는 장애 접수안', 'logs', true),
  S097: spec('설계 데이터 연결', 'ownMenus'),
  S099: spec('등록 메뉴와 내 메뉴 비교', 'menus'),
  S098: spec('메뉴 시험 절차', 'ownMenus'),
  S100: spec('권한 예외 점검표', 'ownMenus'),
};

export function permitted(access, key) {
  const source = ledgers[key];
  if (!source || !access.uid) return false;
  if (['local','own','history'].includes(source.filter)) return true;
  if (access.scoped && !source.scoped) return false;
  if (key === 'daily') return access.views.includes('daily');
  if (key === 'rooms' || key === 'cars') return access.bills.includes(key === 'rooms' ? 'room' : 'vehicle') ||
    (!access.scoped && access.paths?.includes('/support/team-resource-detail'));
  return source.paths.some(path => access.paths?.includes(path));
}

// A report may also have independent evidence, but only if every additional
// ledger is already visible to the signed-in user. Never retry a denied read.
export function reportSpec(id,access,data,job){
  if(job?.preview)return previewSpec(job);
  if(job?.flow)return workflowSpec(job,access);
  if(id==='S029'&&job?.expenseReview)return spec('경비 검토',permitted(access,'office')?'expenses office':'expenses');
  const base=work[id];
  if(id==='S046'&&job?.portfolio)return spec(job.mode==='sales'?'팀별 매출':'팀별 정산 수익률'+(job.mode==='proof'?' · 원장 대조':job.mode==='why'?' · 비용 구조':''),
    job.mode==='sales'?'settlement':'settlement payroll rooms cars expenses'+(job.compare?' priorSettlement':''));
  const extra=id==='S043'?['daily','teams','companies']:
    id==='S052'&&access?.paths?.includes('/payroll/daily-advance-workbook')?['daily','workers','teams']:
    id==='S054'?['payroll','workers','teams']:[];
  if(!base||!extra.length||!access?.uid||!extra.every(k=>permitted(access,k)&&(!data||Array.isArray(data[k]))))return base;
  return {...base,sources:[...base.sources,...extra]};
}
export function rangeFor(id, range, day) {
  const shift = n => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0,10);
  const one = date => ({ from: date, to: date });
  if (id === 'S093') return { from: shift(-6), to: day };
  if (id === 'S052') return one(shift(-1));
  if (id === 'S013') return one(shift(1));
  const weekday = (new Date(day).getUTCDay() + 6) % 7;
  if (id === 'S016') return one(shift(11 - weekday));
  if (id === 'S073') return { from: shift(-weekday), to: shift(6-weekday) };
  return range;
}
