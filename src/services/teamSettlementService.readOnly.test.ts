import { teamSettlementService } from './teamSettlementService';
import { doc, runTransaction } from 'firebase/firestore';
import { listSystemConfigs } from './firestoreCrudCompat';
import type { TeamSettlementDocument } from '../types/teamSettlement';

jest.mock('../config/firebase', () => ({ db: {}, auth: {}, functions: {}, storage: {} }));
jest.mock('firebase/firestore', () => ({ ...jest.requireActual('firebase/firestore'), doc: jest.fn(), runTransaction: jest.fn() }));
jest.mock('./systemMessageService', () => ({ systemMessageService: { notifyTeamSettlementEvent: jest.fn() } }));
jest.mock('../utils/swal', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));
jest.mock('./firestoreCrudCompat', () => ({ listSystemConfigs: jest.fn(), createSystemConfig: jest.fn(), updateSystemConfig: jest.fn() }));
jest.mock('./teamService', () => ({ teamService: { getTeams: jest.fn().mockResolvedValue([{ id: 'team', name: '검증팀' }]) } }));

const autoDocument: TeamSettlementDocument = { teamId: 'team', teamName: '검증팀', yearMonth: '2026-10',
  sales: [], purchases: [], deductions: [], additions: [], summary: { prevCarryover: 0, deposit: 0 },
  updatedAt: '2026-10-01T00:00:00.000Z', confirmedAt: null };

beforeEach(() => {
  jest.mocked(listSystemConfigs).mockResolvedValue({ data: { systemConfigs: [] } } as any);
  localStorage.clear();
});
afterEach(() => jest.restoreAllMocks());

test('문서 키와 팀이 다르면 다른 팀의 수기 내역을 불러와 자동 정산에 섞지 않는다', async () => {
  const wrong = { ...autoDocument, teamId: 'other', summary: { prevCarryover: 0, deposit: 500000 } };
  jest.mocked(listSystemConfigs).mockResolvedValue({ data: { systemConfigs: [
    { id: 'team_settlement_2026-10__team', data: JSON.stringify(wrong) }
  ] } } as never);
  const calculate = jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(autoDocument);
  await expect(teamSettlementService.getTeamSettlement({ ...autoDocument, refreshDraft: true })).rejects.toThrow();
  expect(calculate).not.toHaveBeenCalled();
  expect(runTransaction).not.toHaveBeenCalled();
});

test('두 창에서 같은 정산을 연 뒤 한 창이 확정하면 이전 초안 저장을 거부한다', async () => {
  const id = 'team_settlement_2026-10__team';
  const original: TeamSettlementDocument = { ...autoDocument, transactionMemo: '원본',
    sourceSnapshot: { version: 2, capturedAt: autoDocument.updatedAt, dailyReports: [],
      totals: { sales: 0, purchases: 0, deductions: 0, additions: 0, net: 0 } }
  };
  let data = JSON.stringify(original);
  jest.mocked(doc).mockReturnValue({ id } as never);
  jest.mocked(listSystemConfigs).mockImplementation(async () => ({ data: { systemConfigs: [{ id, data }] } } as never));
  jest.mocked(runTransaction).mockImplementation(async (_db, action) => {
    let pending: string | undefined;
    const result = await action({
      get: async () => ({ exists: () => true, data: () => ({ data }) }),
      set: (_ref: unknown, payload: { data: string }) => { pending = payload.data; },
      delete: jest.fn(),
    } as never);
    if (pending) data = pending;
    return result;
  });
  jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(original);
  const [windowA, windowB] = await Promise.all([
    teamSettlementService.getTeamSettlement(original), teamSettlementService.getTeamSettlement(original),
  ]);
  expect(windowA.revision).toBe(0);
  expect(windowB.revision).toBe(0);
  const confirmed = await teamSettlementService.saveAndConfirmTeamSettlement({ ...windowA, transactionMemo: 'A창 확정 메모' });
  await expect(teamSettlementService.saveTeamSettlement({ ...windowB, transactionMemo: 'B창 이전 메모' })).rejects.toThrow('다른 화면');
  await expect(teamSettlementService.recalculateAndSaveTeamSettlement({ ...original, expectedRevision: windowB.revision })).rejects.toThrow('다른 화면');
  expect(await teamSettlementService.getTeamSettlement(original)).toMatchObject({
    revision: 1, confirmedAt: confirmed.confirmedAt, transactionMemo: 'A창 확정 메모',
  });
});

test('공제 변경은 재검토가 필요하며 확정·재집계·취소 시 사무실비를 정산과 같은 트랜잭션에서 반영한다', async () => {
  const draft = (amount: number): TeamSettlementDocument => ({
    ...autoDocument,
    deductions: [{ id: 'office', source: 'auto', origin: 'office_expense', category: '사무실비', amount }]
  });
  const store = new Map<string, { data?: string; amount?: number }>();
  const configId = 'team_settlement_2026-10__team';
  const configPath = 'system_configs/' + configId;
  const feePath = 'office_transactions/SETTLEMENT_FEE_team_202610';
  jest.mocked(doc).mockImplementation(((_db: unknown, collection: string, id: string) => ({ path: collection + '/' + id })) as never);
  jest.mocked(listSystemConfigs).mockImplementation(async () => ({ data: { systemConfigs: store.has(configPath) ? [
    { id: configId, data: store.get(configPath)?.data }
  ] : [] } } as never));
  let rejectFee = false;
  jest.mocked(runTransaction).mockImplementation(async (_db, action) => {
    const pending = new Map(store);
    const result = await action({
      get: async ({ path }: { path: string }) => ({ exists: () => store.has(path), data: () => store.get(path) }),
      set: ({ path }: { path: string }, payload: object) => {
        if (path === feePath && rejectFee) throw new Error('fee-failed');
        pending.set(path, payload);
      },
      delete: ({ path }: { path: string }) => pending.delete(path)
    } as never);
    store.clear();
    pending.forEach((value, key) => store.set(key, value));
    return result;
  });
  const calculate = jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(draft(20000));
  const review = jest.fn().mockResolvedValue(false);
  await expect(teamSettlementService.saveAndConfirmTeamSettlement(draft(10000))).rejects.toThrow('재검토');
  await expect(teamSettlementService.saveAndConfirmTeamSettlement(draft(10000), review)).rejects.toThrow('재검토');
  expect(review).toHaveBeenCalledWith([expect.stringMatching(/사무실비.*10,000.*20,000/)]);
  expect(runTransaction).not.toHaveBeenCalled();
  review.mockResolvedValue(true);
  rejectFee = true;
  await expect(teamSettlementService.saveAndConfirmTeamSettlement(draft(10000), review)).rejects.toThrow('fee-failed');
  expect(store.size).toBe(0);
  rejectFee = false;
  const confirmed = await teamSettlementService.saveAndConfirmTeamSettlement(draft(10000), review);
  expect(confirmed.deductions[0].amount).toBe(20000);
  expect(store.get(feePath)?.amount).toBe(20000);
  calculate.mockResolvedValue(draft(30000));
  const recalculate = { ...confirmed, keepConfirmed: true, expectedRevision: confirmed.revision };
  await expect(teamSettlementService.recalculateAndSaveTeamSettlement(recalculate)).rejects.toThrow('재검토');
  review.mockResolvedValueOnce(false);
  await expect(teamSettlementService.recalculateAndSaveTeamSettlement(recalculate, review)).rejects.toThrow('재검토');
  expect(review).toHaveBeenLastCalledWith([expect.stringMatching(/사무실비.*20,000.*30,000/)]);
  expect(store.get(feePath)?.amount).toBe(20000);
  expect(JSON.parse(store.get(configPath)?.data ?? '{}').revision).toBe(confirmed.revision);
  await teamSettlementService.recalculateAndSaveTeamSettlement(recalculate, review);
  expect(store.get(feePath)?.amount).toBe(30000);
  calculate.mockResolvedValue({ ...draft(30000), sales: [
    { id: 'new', source: 'auto', origin: 'daily_report', kind: '직영', siteName: '미입력', manDay: 2, amount: 0 }
  ] });
  await expect(teamSettlementService.recalculateAndSaveTeamSettlement({ ...confirmed, keepConfirmed: true }, review))
    .rejects.toThrow('sales-amount:new');
  await teamSettlementService.unconfirmTeamSettlement(confirmed);
  expect(store.has(feePath)).toBe(false);
  expect(JSON.parse(store.get(configPath)?.data ?? '{}').confirmedAt).toBeNull();
  expect(runTransaction).toHaveBeenCalledTimes(4);
});

test.each([false, true])('신규·구형 정산 조회는 기본적으로 저장하지 않는다 (구형=%s)', async legacy => {
    if (legacy) jest.mocked(listSystemConfigs).mockResolvedValue({ data: { systemConfigs: [{
      id: 'team_settlement_2026-10__team', data: JSON.stringify(autoDocument)
    }] } } as any);
    jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(autoDocument);
    const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
    const result = await teamSettlementService.getTeamSettlement({ yearMonth: '2026-10', teamId: 'team' });
    expect(result.teamId).toBe('team');
    expect(save).not.toHaveBeenCalled();
    await teamSettlementService.getTeamSettlement({ yearMonth: '2026-10', teamId: 'team', persistSnapshot: true });
    expect(save).toHaveBeenCalledTimes(1);
});

test('브라우저의 구 지원단가를 조회해도 서버로 자동 이관하지 않는다', async () => {
  localStorage.setItem('support-team-payment-rate-overrides-v1:2026-10', JSON.stringify({ bulkSupportRate: 270000 }));
  const save = jest.spyOn(teamSettlementService, 'saveSupportRateOverrides');
  const result = await teamSettlementService.getSupportRateOverrides('2026-10');
  expect(result.bulkSupportRate).toBe(270000);
  expect(save).not.toHaveBeenCalled();
});

test.each([false, true])('기존 정산을 읽을 때 미확정 자동금액만 비우고 저장 요청을 보내지 않는다 (확정=%s)', async confirmed => {
  const saved: TeamSettlementDocument = {
    ...autoDocument, confirmedAt: confirmed ? '2026-10-02T00:00:00.000Z' : null,
    sales: [
      { id: 'auto', source: 'auto', origin: 'daily_report', kind: '직영', siteName: '자동 현장', manDay: 2, amount: 400000 },
      { id: 'entered', source: 'auto', origin: 'support_client_site', kind: '직영', siteName: '입력 현장', manDay: 3, amount: 900000, amountOverridden: true }
    ],
    sourceSnapshot: { version: 2, capturedAt: '2026-10-01T00:00:00.000Z', dailyReports: [],
      totals: { sales: 1300000, purchases: 0, deductions: 0, additions: 0, net: 1300000 } }
  };
  jest.mocked(listSystemConfigs).mockResolvedValue({ data: { systemConfigs: [{
    id: 'team_settlement_2026-10__team', data: JSON.stringify(saved)
  }] } } as any);
  const calculate = jest.spyOn(teamSettlementService, 'calculateAutoSettlement');
  const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
  const result = await teamSettlementService.getTeamSettlement({ yearMonth: '2026-10', teamId: 'team', persistSnapshot: true });
  expect(result.sales.map(row => row.amount)).toEqual([confirmed ? 400000 : 0, 900000]);
  expect(saved.sales[0].amount).toBe(400000);
  expect(calculate).not.toHaveBeenCalled();
  expect(save).not.toHaveBeenCalled();
});

test.each([false, true])('재집계는 직접 입력한 금액과 확정했던 금액을 보존한다 (확정=%s)', async confirmed => {
  const generated: TeamSettlementDocument = { ...autoDocument,
    sales: [{ id: 'direct', source: 'auto', origin: 'daily_report', kind: '직영', siteName: '검증 현장', manDay: 5, amount: 0 }],
    sourceSnapshot: { version: 2, manualContractDirectAmounts: true, capturedAt: '2026-10-01T00:00:00.000Z', dailyReports: [],
      totals: { sales: 0, purchases: 0, deductions: 0, additions: 0, net: 0 } }
  };
  const saved: TeamSettlementDocument = { ...generated,
    confirmedAt: confirmed ? '2026-10-02T00:00:00.000Z' : null,
    sales: [{ ...generated.sales[0], manDay: 3, amount: 900000, amountOverridden: confirmed ? undefined : true }]
  };
  jest.mocked(listSystemConfigs).mockResolvedValue({ data: { systemConfigs: [{
    id: 'team_settlement_2026-10__team', data: JSON.stringify(saved)
  }] } } as any);
  jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(generated);
  const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
  await teamSettlementService.recalculateAndSaveTeamSettlement({ yearMonth: '2026-10', teamId: 'team', keepConfirmed: confirmed });
  expect(save).toHaveBeenCalledWith(expect.objectContaining({
    sales: [expect.objectContaining({ manDay: 5, amount: 900000, amountOverridden: true })],
    confirmedAt: saved.confirmedAt
  }));
});
