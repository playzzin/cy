import type { Feature } from './positionPolicy';
import { isOperation } from './operations/routing';

type Mode = '초안' | '조회' | '비교' | '신청·등록' | '인계' | '파일' | '예약';
type Entry = [Feature, string, string, Mode, string, string];

// Stable action IDs from the plan. Neither a model nor a URL can provide an executor.
export const tasks = {
  A01: ['read','내 메뉴 찾기','일반','조회','지금 보이는 메뉴에서 이름과 바로가기를 찾습니다.','화면 찾기 어디서 메뉴 위치'],
  A02: ['read','메뉴가 안 보이는 이유','일반','조회','현재 직책에 표시되는 메뉴 구성을 확인합니다.','권한 누락 숨김 메뉴 설정'],
  A03: ['read','공수와 실인원 분석','일보·현장','조회','팀·현장별 공수와 중복을 뺀 인원을 집계합니다.','작업자 일보 출역 인원 통계'],
  A04: ['read','미제출 일보 찾기','일보·현장','비교','확정 배정과 일보를 대조해 빠진 현장을 찾습니다.','미작성 일보 누락 미등록 어제'],
  A05: ['support','외부지원 노무내역서','급여·정산','조회','다른 팀을 지원하러 간 월별 내역서를 미리 봅니다.','외부지원간곳 지원인력 노무비'],
  A06: ['support','외부지원 엑셀 저장','급여·정산','파일','월별 노무내역서를 열어 금액 확인 후 파일로 저장합니다.','외부지원간곳 노무비 다운로드 xlsx'],
  A07: ['read','확정 정산 근거 비교','급여·정산','비교','저장된 일보와 지원비 등 확정 근거를 확인합니다.','정산서 대조 차감 확정액'],
  A08: ['save','저장한 분석 다시 실행','일반','조회','내가 보관한 분석 조건으로 원장을 다시 조회합니다.','개인 보고서 재실행 양식'],
  A09: ['receipt','영수증 사진 읽기','경비·서류','초안','영수증에서 사용일·금액·결제 정보를 읽어 초안을 만듭니다.','판독 식대 사진 경비 인식'],
  A10: ['receipt','경비 등록 검토','경비·서류','신청·등록','영수증과 청구팀을 대조한 뒤 직접 승인해 등록합니다.','사용팀 경비입력 영수증 승인 요청'],
  A11: ['worker','신분증·통장 읽기','인력','초안','신분증과 통장에서 작업자 정보를 읽어 초안을 만듭니다.','신규자 계좌 사진 판독'],
  A12: ['worker','신규 작업자 등록','인력','신청·등록','증빙과 중복 여부를 확인하고 승인해 등록합니다.','입사 근로자 등록 신청 신규 인력'],
  A13: ['advance','가불 신청','급여·정산','신청·등록','작업자와 귀속 월을 확인하고 가불을 신청합니다.','선급금 가불금 신청'],
  A14: ['memo','월별 청구메모','급여·정산','신청·등록','청구서의 기존 메모를 열어 수정합니다.','청구 메모 편집 비고'],
  A15: ['notice','미제출 팀 안내문','일보·현장','조회','일보 제출이 필요한 담당 팀에 보낼 문구를 준비합니다.','미제출 안내 문자 초안'],
  A16: ['preflight','엑셀 사전 점검','경비·서류','파일','등록 전 열 구성과 중복 및 오류 행을 검사합니다.','일괄 입력 업로드 xlsx 엑셀 오류'],
  A17: ['receivable','완납·미수금 추적','매출·청구','비교','입금 연결과 감액 이력으로 남은 잔액을 확인합니다.','미수금 완납 재등장 거래처 입금'],
  A18: ['lodging','숙소 청구팀 변경안','매출·청구','비교','적용일을 기준으로 변경 전후 청구팀을 비교합니다.','숙소 변경 이사 월세 배정'],
  A19: ['cardCheck','카드 명세와 청구 대조','매출·청구','비교','카드 승인과 취소 내역을 청구액과 대조합니다.','법인 카드 취소 차액 명세서'],
  A20: ['material','자재 입출고 등록','일보·현장','신청·등록','현재 재고와 반영 후 수량을 확인한 뒤 승인합니다.','자재 입고 출고 자재창고'],
  A21: ['dispatch','지원팀 배정 변경안','일보·현장','비교','한 현장의 배정 변경이 다른 현장에 미칠 영향을 봅니다.','현장일정 지원팀 추가 삭제 배치'],
  A22: ['dailyEdit','일보 수정 가능 여부','일보·현장','비교','마감 여부와 공수·단가를 바꾼 합계를 미리 봅니다.','일보 수정 공수 단가 마감'],
  A23: ['estimateDiff','견적서 버전 비교','매출·청구','비교','기준 견적서와 수정본의 금액·품목 차이를 확인합니다.','견적 변경 비교 공급자'],
  A24: ['planReview','시공계획 검토 의견','일보·현장','조회','이전 도면과 현재 검토본의 남은 의견을 모아 봅니다.','시공계획서 미해결 도면'],
  A25: ['declaration','프리랜서 신고 누락','인력','비교','귀속 팀과 퇴사월에 따라 신고액을 확인합니다.','미신고 노무 신고금액 퇴사'],
  A26: ['wageSource','급여 원장 대조','급여·정산','비교','통합급여의 초안과 확정 원장 공제액을 비교합니다.','월급 급여내역 통합급여 공제'],
  A27: ['bankCheck','이체 전 계좌 점검','급여·정산','인계','지급 원본과 계좌 누락을 확인하고 은행용 메뉴를 엽니다.','국민은행 송금 계좌번호 예금주'],
  A28: ['accountReview','작업자 계정 연결 검토','인력','인계','소속 팀의 연결 대기 신청을 승인 화면에서 확인합니다.','로그인 계정 가입 승인'],
  A29: ['invoiceCheck','계산서 발행 전 확인','매출·청구','인계','사업자와 금액을 대조하고 발행 기록을 확인합니다.','세금계산서 발급 중복 상태'],
  A30: ['messageDraft','거래처 안내문 준비','경비·서류','인계','Gemini로 문안을 만들고 ERP 메시지 화면에 전달합니다.','메일 메시지 초안 작성 정산 회신'],
  A31: ['usage','내 Gemini 사용량','일반','조회','이번 달 내 분석 호출과 추정 비용을 확인합니다.','사용료 토큰 모델 비용'],
  A32: ['schedule','읽기 보고서 예약','일반','예약','저장한 분석을 한국 시간에 맞춰 예약하거나 중지합니다.','월간 매주 자동 정기 보고서 예약'],
  A33: ['receiptBatch','영수증 묶음 신청','경비·서류','신청·등록','여러 장을 거래별로 대조한 뒤 선택한 건만 사무실에 신청합니다.','경비 신청 일괄 여러장 중복 증빙 팀장 접수 내역'],
  A34: ['workerRequest','팀 작업자 등록 신청','인력','신청·등록','가상 신분증과 통장을 대조하고 사무실 승인과 첫 배정 준비 상태를 확인합니다.','팀원 신규 근로자 신청 신분증 통장 예금주 중복 확인 접수 첫 배정 준비'],
  A35: ['dailyRoutine','미제출 일보 반복 점검','일보·현장','예약','전날 확정 배정과 일보를 대조하고 팀별 문구를 내 작업함에 준비합니다.','전일 누락 일보 반복 업무 평일 매일 월말 변경 시 안내문 평가'],
  A36: ['materialSlip','자재 입고 전표 대조','일보·현장','신청·등록','납품 전표와 자재 규격, 주문 잔량을 확인하고 선택한 품목만 입고합니다.','자재 입고 전표 사진 판독 주문서 발주서 기입고 단위 납품서 규격 비교'],
  A37: ['preclose','정산 마감 전 점검','급여·정산','예약','마감 전날 공수·단가·청구 차이와 지급·서류 누락 후보를 점검합니다.','팀 정산 마감전 차이 월말 지원단가 지급 증빙 서류 누락 반복 예약'],
  A38: ['balanceWatch','미수금 잔액 변동 추적','매출·청구','예약','완납 후 다시 나타난 미수금과 입금·감액·계산서 변경 근거를 비교합니다.','미수금 완납 재등장 잔액 변동 감시 입금 취소 연결 변경 추적 계산서 수정 이력'],
  A39: ['payrollClose','급여 마감 점검','급여·정산','비교','월별 급여에서 공수·단가·가불·공제·위임·신고 확인 건만 모아 원본 행을 보여줍니다.','통합급여 마감 일급 공수 가불 공제 위임장 누락 세전 신고 급여 마감 도와줘'],
  A40: ['dailyCorrection','출력일보 공수 정정','일보·현장','신청·등록','선택한 작업자의 공수와 금액을 먼저 대조하고 확인한 행만 가상 일보에 저장합니다.','출력일보 수정 공수만 정정 변경 잘못 입력 고쳐줘 금액 되돌리기'],
  A41: ['billingTransfer','숙소·차량·카드 청구팀 변경','매출·청구','신청·등록','적용일 전후 세 달을 비교하고 청구팀 이력과 초안을 가상 원장에 반영합니다.','청구팀 변경 월중 이관 숙소 차량 카드 변경일 적용일 배정 분할'],
  A42: ['statementMemo','대납출력부 청구메모 추가','급여·정산','신청·등록','월·팀별 기존 메모와 새 문구를 대조하고 승인 후 가상 청구서에 한 번만 추가합니다.','대납 출력부 청구 메모 추가 충돌 이어쓰기'],
  A43: ['billingConsult','청구팀 담당자 확인','매출·청구','인계','청구팀 두 후보를 담당자에게 묻고, 회신과 최신 원장을 대조해 새 변경안을 검토합니다.','청구팀 보완 요청 회신 담당자 확인 질문 숙소 차량 카드 후보'],
  A44: ['monthlySupport','월별 지원 노무내역서','급여·정산','조회','말하거나 입력한 조건으로 월·팀·현장별 지원 방향을 검토하고 엑셀을 대조합니다.','월별 지원 보고 외부지원간곳 외부지원온곳 내부지원 지원 나간 곳 음성 엑셀 후속 지시'],
  A45: ['myRequests','내가 요청한 할 일 점검','개인 업무','조회','내 계정으로 만든 요청의 진행 상태와 기한 초과, 오늘 마감 건수를 확인합니다.','할일 할 일 내 요청 마감 기한 긴급'],
  A46: ['myChecklist','내 스마트 메모 체크리스트 점검','개인 업무','조회','내 계정의 스마트 메모에서 미완료 체크 항목과 중요 메모 건수를 집계합니다.','메모장 체크리스트 미완료 미체크'],
  A47: ['menuActions','메뉴별 원본 업무','일반','인계','ERP 메뉴의 조회·등록·수정·출력을 찾고 검토합니다. 할 일과 스마트 메모의 목록·등록·수정·엑셀, 재직·해촉증명서, 견적서 등 원본 기능을 연결합니다.','메뉴별 기능 조회 새 요청 작성 자료 편집 PDF 인쇄 개인 자료'],
} satisfies Record<string, Entry>;

export type TaskId = keyof typeof tasks;
// What this assistant can do, not the authority of the destination ERP screen.
// Keep this exhaustive so that adding a tool requires an explicit review of the write boundary.
const capabilities = {
  A01:'read', A02:'read', A03:'read', A04:'read', A05:'handoff', A06:'handoff', A07:'read', A08:'read',
  A09:'draft', A10:'approve', A11:'draft', A12:'approve', A13:'apply', A14:'confirm', A15:'draft', A16:'read',
  A17:'read', A18:'preview', A19:'read', A20:'approve', A21:'preview', A22:'preview', A23:'read', A24:'read',
  A25:'read', A26:'read', A27:'handoff', A28:'handoff', A29:'handoff', A30:'handoff', A31:'read', A32:'schedule',
  A33:'apply', A34:'apply', A35:'schedule', A36:'approve', A37:'schedule', A38:'schedule', A39:'read',
  A40:'reversible', A41:'reversible', A42:'reversible', A43:'apply', A44:'read', A45:'read', A46:'read', A47:'handoff',
} satisfies Record<TaskId,'read'|'draft'|'preview'|'apply'|'approve'|'confirm'|'handoff'|'schedule'|'reversible'>;
export const taskIds = Object.keys(tasks) as TaskId[];
export const isTask = (value:unknown): value is TaskId => typeof value==='string' && Object.hasOwn(tasks,value);
export const describes = (id:TaskId) => {
  const [feature,title,group,mode,detail,keywords] = tasks[id];
  return {id,feature,title,group,mode,detail,keywords,extent:capabilities[id],canResume:isOperation(feature)};
};
export function featureAllowed(id:TaskId, features:Feature[]) {
  return features.includes('read') && features.includes('workHub') && features.includes(tasks[id][0]) &&
    (id!=='A06'||features.includes('export')) && (id!=='A32'||features.includes('save')) &&
    (id!=='A37'||(features.includes('save')&&features.includes('schedule'))) &&
    (id!=='A38'||(features.includes('receivable')&&features.includes('save')&&features.includes('schedule'))) &&
    (id!=='A39'||(features.includes('wageSource')&&features.includes('declaration'))) &&
    (id!=='A40'||(features.includes('dailyEdit')&&features.includes('save'))) &&
    (id!=='A41'||(features.includes('save')&&features.includes('lodging')&&features.includes('cardCheck'))) &&
    (id!=='A42'||(features.includes('save')&&features.includes('memo'))) &&
    (id!=='A43'||['billingTransfer','save','lodging','cardCheck'].every(f=>features.some(v=>v===f))) &&
    (id!=='A44'||features.includes('support')) &&
    (id!=='A36'||features.includes('material')) &&
    (id!=='A35'||(features.includes('save')&&features.includes('schedule')&&features.includes('notice')));
}
