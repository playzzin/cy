import React, { useEffect, useState } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { isDevPreviewFrame } from '../../utils/devPreviewRuntime';

export const featureLabels = {
  read: '조회·분석', export: '엑셀·PDF 출력', save: '분석 저장·재실행',
  schedule: '정기 보고서', support: '외부지원 노무내역서', usage: '내 사용량·비용 분석',
  receipt: '영수증 경비입력', worker: '신분증 작업자 등록',
  advance: '가불 신청', memo: '월별 청구메모', notice: '미제출 안내문', preflight: '엑셀 사전 점검',
  receivable: '완납·미수금 추적',
  lodging: '숙소 청구팀 변경안',
  cardCheck: '카드 명세·청구 대조',
  material: '자재 입출고 등록',
  dispatch: '지원팀 배정 변경안',
  dailyEdit: '일보 수정 점검',
  estimateDiff: '견적서 버전 비교',
  planReview: '미해결 검토 의견',
  declaration: '프리랜서 신고 점검',
  wageSource: '급여 원장 대조',
  bankCheck: '이체 전 계좌 점검',
  accountReview: '작업자 계정 연결 검토',
  invoiceCheck: '계산서 발행 전 확인',
  messageDraft: '거래처 안내문 준비',
  workHub: '업무 선택·추천 및 내 작업함',
  screenCheck: '현재 화면의 표·필수 입력 점검',
  menuActions: '메뉴별 원본 업무 · 개인 자료 편집 및 출력 (가상 환경)',
  myRequests: '내가 요청한 할 일 진행 점검',
  myChecklist: '내 스마트 메모 체크리스트 점검',
  receiptBatch: '영수증 묶음 신청',
  workerRequest: '팀 작업자 등록 신청 (가상 서류 연습)',
  dailyRoutine: '미제출 일보 반복 점검 (가상 자료)',
  preclose: '정산 마감 전 점검 (가상 자료)',
  balanceWatch: '미수금 잔액 변동 추적 (가상 자료)',
  payrollClose: '급여 마감 점검 (가상 자료)',
  dailyCorrection: '선택한 일보 공수 정정 (가상 자료)',
  billingTransfer: '숙소·차량·카드 청구팀 변경 (가상 자료)',
  statementMemo: '대납출력부 청구메모 추가 (가상 자료)',
  billingConsult: '청구팀 담당자 확인·회신 (가상 자료)',
  monthlySupport: '월별 지원 노무내역서 (가상 자료)',
  supportVoice: '월별 지원 보고 음성 입력 (Gemini)',
  materialSlip: '자재 입고 전표 대조 (가상 자료)',
};
export type Feature = keyof typeof featureLabels;
type Access = { enabled: boolean; dev: boolean; manage: boolean; positionId: string; features: Feature[]; revision: number; runtimeRevision: number; scopeRevision?: string };
const pending = new Map<string, Promise<Access>>();
const event = 'cy-agent-role-change';
export async function callAgent<T>(data: object, name = 'aiAgentPermissions'): Promise<T> {
  const [{ functions, auth }, { httpsCallable }] = await Promise.all([import('../../config/firebase'), import('firebase/functions')]);
  const uid = auth.currentUser?.uid;
  if (!uid || isDevPreviewFrame) throw new Error('로그인 계정을 확인해 주세요.');
  const response = await httpsCallable<object, T>(functions, name, { timeout: name === 'aiAgentIntake' || name === 'aiAgentReceiptBatch' || name === 'aiAgentWorkerRequest' ? 180000 : name === 'aiAgentOperations' || name === 'aiAgentReviews' || name === 'aiAgentWorkHub' || name === 'aiAgentRoutines' || name === 'aiAgentPreclose' || name === 'aiAgentBalanceWatch' || name === 'aiAgentPayrollClose' || name === 'aiAgentDailyCorrection' || name === 'aiAgentBillingTransfer' || name === 'aiAgentMonthlySupport' || name === 'aiAgentStatementMemo' || name === 'aiAgentMaterialSlips' ? 90000 : 20000 })(data);
  if (uid !== auth.currentUser?.uid) throw new Error('로그인 계정이 바뀌었습니다.');
  return response.data;
}
export function invalidateAgentAccess() {
  pending.clear();
  window.dispatchEvent(new Event(event));
  try { localStorage.setItem(event, String(Date.now())); } catch { /* Current tab already updated. */ }
}
export function useAgentAccess(active = false) {
  const { currentUser } = useAuth();
  const uid = currentUser?.uid;
  const [state, setState] = useState<{ uid: string; access?: Access; failed?: boolean }>();
  useEffect(() => {
    if (!uid || isDevPreviewFrame) return;
    let seq = 0;
    const load = () => {
      const current = ++seq;
      let promise = pending.get(uid);
      if (!promise) {
        promise = callAgent<Access>({ action: 'status' }).finally(() => { if (pending.get(uid) === promise) pending.delete(uid); });
        pending.set(uid, promise);
      }
      promise.then(access => { if (current === seq) setState({ uid, access }); },
        () => { if (current === seq) setState({ uid, failed: true }); });
    };
    const storage = (e: StorageEvent) => { if (e.key === event) load(); };
    const refresh = () => { if (!document.hidden) load(); };
    load();
    window.addEventListener(event, load);
    window.addEventListener('storage', storage);
    document.addEventListener('visibilitychange', refresh);
    const timer = active ? window.setInterval(refresh, 45000) : undefined;
    return () => {
      seq++;
      window.clearInterval(timer);
      window.removeEventListener(event, load);
      window.removeEventListener('storage', storage);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [uid, active]);
  const resolved = uid && state?.uid === uid ? state : undefined;
  return { access: resolved?.access, failed: resolved?.failed, loading: !!uid && !isDevPreviewFrame && !resolved };
}

export function AgentGate({ children, devOnly, quiet, feature }: { children: React.ReactNode; devOnly?: boolean; quiet?: boolean; feature?: Feature }) {
  const { access, loading, failed } = useAgentAccess(!quiet);
  if (access?.enabled && (!devOnly || access.dev) && (!feature || access.features.includes(feature))) return <>{children}</>;
  if (quiet) return null;
  return <AgentAccessNotice loading={loading} failed={failed} />;
}

export function AgentAccessNotice({ loading, failed }: { loading: boolean; failed?: boolean }) {
  return <div role="status" className="p-6 text-center">
    {loading ? 'AI 업무 권한 확인 중…' : failed ? 'AI 권한 서버에 연결할 수 없습니다.' :
      '현재 직책에는 이 AI 업무 권한이 없습니다. 통합메뉴관리 담당자에게 문의해 주세요.'}
    {!loading && <button type="button" onClick={invalidateAgentAccess} className="block mx-auto mt-4 underline">다시 확인</button>}
  </div>;
}
