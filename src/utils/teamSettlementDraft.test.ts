import type { TeamSettlementDocument } from '../types/teamSettlement';
import { TeamSettlementDocumentSchema } from '../types/teamSettlement';
import {
  createTeamSettlementDraftFingerprint,
  getTeamSettlementAmountChanges,
  getTeamSettlementConfirmationIssues
} from './teamSettlementDraft';

const buildDocument = (): TeamSettlementDocument => ({
  yearMonth: '2026-08',
  teamId: 'team-1',
  teamName: '테스트팀',
  sales: [],
  purchases: [],
  deductions: [],
  additions: [],
  summary: { prevCarryover: 0, deposit: 0 },
  confirmedAt: null,
  updatedAt: '2026-08-04T00:00:00.000Z'
});

describe('teamSettlementDraft', () => {
  test('동일한 원천 키가 두 번 포함된 구형 정산도 실제 합계 감소를 재검토한다', () => {
    const row = { id: 'fee', source: 'auto' as const, origin: 'office_expense' as const, category: '사무실비', amount: 10000 };
    const before = { ...buildDocument(), deductions: [row, row] };
    const after = { ...buildDocument(), deductions: [row] };
    expect(getTeamSettlementAmountChanges(before, after)).toEqual([expect.stringMatching(/사무실비.*20,000.*10,000/)]);
  });

  test('중복된 공제나 추가 항목은 확정 전에 알린다', () => {
    const doc = buildDocument();
    const row = { id: 'same', source: 'manual' as const, origin: 'manual' as const, category: '경비', amount: 1000 };
    doc.deductions = [row, row];
    doc.additions = [row, row];
    expect(getTeamSettlementConfirmationIssues(doc).filter(issue => issue.code.startsWith('duplicate:'))).toHaveLength(2);
  });
  test('메모를 저장 형식에 보존하고 작성·삭제를 미저장 변경으로 인식한다', () => {
    const original = buildDocument();
    const edited = TeamSettlementDocumentSchema.parse({ ...original, transactionMemo: '확인할 내용\n전달사항' });
    expect(edited.transactionMemo).toBe('확인할 내용\n전달사항');
    expect(TeamSettlementDocumentSchema.safeParse(original).success).toBe(true);
    expect(createTeamSettlementDraftFingerprint(edited)).not.toBe(createTeamSettlementDraftFingerprint(original));
    expect(createTeamSettlementDraftFingerprint({ ...edited, transactionMemo: '' })).not.toBe(createTeamSettlementDraftFingerprint(edited));
  });

  test('저장 시각과 확정 시각은 편집 변경으로 계산하지 않는다', () => {
    const first = buildDocument();
    const second = {
      ...first,
      confirmedAt: '2026-08-04T01:00:00.000Z',
      updatedAt: '2026-08-04T01:00:00.000Z'
    };

    expect(createTeamSettlementDraftFingerprint(first)).toBe(
      createTeamSettlementDraftFingerprint(second)
    );
  });

  test('공수는 있지만 금액이 없는 거래를 확정 전 검토 항목으로 반환한다', () => {
    const doc = buildDocument();
    doc.sales.push({
      id: 'sale-1',
      source: 'auto',
      origin: 'daily_report',
      kind: '도급',
      siteName: 'A현장',
      manDay: 3,
      amount: 0
    });

    expect(getTeamSettlementConfirmationIssues(doc)).toEqual([
      expect.objectContaining({ code: 'sales-amount:sale-1' })
    ]);
  });

  test('비어 있는 수기 조정 항목을 확정 전 검토 항목으로 반환한다', () => {
    const doc = buildDocument();
    doc.additions = [{
      id: 'addition-1',
      source: 'manual',
      origin: 'manual',
      category: '',
      amount: 0
    }];

    expect(getTeamSettlementConfirmationIssues(doc)).toEqual([
      expect.objectContaining({ code: 'manual-addition:addition-1' })
    ]);
  });

  test('저장된 원천 스냅샷 합계와 자동집계 금액이 다르면 오류를 반환한다', () => {
    const doc = buildDocument();
    doc.sales = [{
      id: 'sale-snapshot',
      source: 'auto',
      origin: 'daily_report',
      kind: '직영',
      siteName: 'A현장',
      manDay: 1,
      amount: 100000
    }];
    doc.sourceSnapshot = {
      version: 1,
      capturedAt: '2026-08-04T00:00:00.000Z',
      dailyReports: [],
      totals: {
        sales: 90000,
        purchases: 0,
        deductions: 0,
        additions: 0,
        net: 90000
      }
    };

    expect(getTeamSettlementConfirmationIssues(doc)).toEqual([
      expect.objectContaining({ code: 'snapshot-total:sales', targetId: 'settlement-transactions' })
    ]);
  });
});
