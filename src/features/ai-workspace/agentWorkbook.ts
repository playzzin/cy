import { callAgent, type Feature } from './AgentAccess';
import { auth } from '../../config/firebase';
import type { LaborSheetCheck, LaborStatementDocument } from '../../pages/payroll/utils/laborStatementWorkbook';
import { summarizeSheet } from '../../pages/payroll/utils/laborStatementOutput';

type Access = { enabled: boolean; features: Feature[]; positionId: string; revision: number; runtimeRevision: number };
async function grant() {
  const uid = auth.currentUser?.uid;
  const access = await callAgent<Access>({ action: 'status' });
  if (!uid || !access.enabled || !access.features.includes('export') || !access.features.includes('support')) {
    throw new Error('외부지원과 파일 출력 권한이 필요합니다.');
  }
  return JSON.stringify([uid, access.positionId, access.revision, access.runtimeRevision]);
}

export async function verifyAgentWorkbook(documents: LaborStatementDocument[], month: string) {
  if (!documents.length || documents.some(doc => doc.month !== month)) throw new Error('조회 월을 확인해 주세요.');
  const initial = await grant();
  const expected = documents.map(doc => {
    const value = summarizeSheet(doc);
    return { days: value.totalManDay, amount: doc.showBillingColumns ? value.totalAmount : 0,
      total: doc.showBillingColumns ? value.combinedAmount : 0 };
  });
  return async (actual: LaborSheetCheck[]) => {
    if (actual.length !== expected.length || expected.some((row, i) => row.days !== actual[i].days ||
        row.amount !== actual[i].amount || row.total !== actual[i].total)) throw new Error('노무내역서 대조 실패');
    if (await grant() !== initial) throw new Error('파일 생성 중 권한 변경');
  };
}
