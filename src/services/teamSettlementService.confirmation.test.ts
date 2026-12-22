import type { TeamSettlementDocument } from '../types/teamSettlement';
import { accommodationBillingService } from './accommodationBillingService';
import { cardBillingService } from './cardBillingService';
import { companyService } from './companyService';
import { dailyReportService } from './dailyReportService';
import { siteService } from './siteService';
import { supportClientSiteAllocationService } from './supportClientSiteAllocationService';
import { supportRateService } from './supportRateService';
import { teamExpenseLedgerService } from './teamExpenseLedgerService';
import { teamService } from './teamService';
import { teamSettlementService } from './teamSettlementService';
import { vehicleBillingService } from './vehicleBillingService';
import { accommodationAssignmentService } from './accommodationAssignmentService';
import { accommodationService } from './accommodationService';
import { manpowerService } from './manpowerService';

jest.mock('../config/firebase', () => ({
  db: {},
  auth: {},
  functions: {},
  storage: {}
}));

jest.mock('./dailyAdvanceStatementRecruiterFeeService', () => ({
  dailyAdvanceStatementRecruiterFeeService: { getFeesByMonth: async () => [] }
}));

jest.mock('../utils/swal', () => ({
  toast: {
    error: jest.fn(),
    success: jest.fn(),
    warning: jest.fn()
  }
}));

jest.mock('./systemMessageService', () => ({
  systemMessageService: {
    notifyTeamSettlementEvent: jest.fn().mockResolvedValue(undefined)
  }
}));

const buildDocument = (autoDeductionAmount: number): TeamSettlementDocument => ({
  yearMonth: '2026-08',
  teamId: 'team-1',
  teamName: '테스트팀',
  sales: [],
  purchases: [],
  deductions: autoDeductionAmount > 0
    ? [{
      id: 'vehicle_billing:2026-08:vehicle-1',
      source: 'auto',
      origin: 'vehicle_billing',
      category: '차량비',
      amount: autoDeductionAmount
    }]
    : [],
  additions: [],
  summary: { prevCarryover: 0, deposit: 0 },
  sourceSnapshot: {
    version: 1,
    capturedAt: '2026-08-19T00:00:00.000Z',
    dailyReports: [],
    totals: {
      sales: 0,
      purchases: 0,
      deductions: autoDeductionAmount,
      additions: 0,
      net: -autoDeductionAmount
    }
  },
  confirmedAt: null,
  updatedAt: '2026-08-19T00:00:00.000Z'
});

describe('teamSettlementService confirmation freshness', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('확정 취소 시 저장된 금액·수기 내역·원천을 유지하고 수정 가능한 문서를 반환한다', async () => {
    const confirmed = { ...buildDocument(100000), confirmedAt: '2026-09-30T00:00:00.000Z', transactionMemo: '유지할 메모' };
    jest.spyOn(teamSettlementService, 'getTeamSettlement').mockResolvedValue(confirmed);
    const calculate = jest.spyOn(teamSettlementService, 'calculateAutoSettlement');
    const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
    const result = await teamSettlementService.unconfirmTeamSettlement({ yearMonth: confirmed.yearMonth, teamId: confirmed.teamId });
    expect(result).toEqual({ ...confirmed, confirmedAt: null, updatedAt: expect.any(String) });
    expect(save).toHaveBeenCalledWith(result, { allowUnconfirm: true });
    expect(calculate).not.toHaveBeenCalled();
    expect(confirmed.confirmedAt).not.toBeNull();
  });

  it('취소 저장 실패를 성공으로 반환하지 않는다', async () => {
    jest.spyOn(teamSettlementService, 'getTeamSettlement').mockResolvedValue({ ...buildDocument(100000), confirmedAt: '2026-09-30T00:00:00.000Z' });
    jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockRejectedValue(new Error('save-failed'));
    await expect(teamSettlementService.unconfirmTeamSettlement({ yearMonth: '2026-08', teamId: 'team-1' })).rejects.toThrow('save-failed');
  });

  it('도급·직영은 공수만 가져오고 급여 대신 대납청구 금액만 공제한다', async () => {
    jest.spyOn(manpowerService, 'getWorkers').mockResolvedValue([]);
    // 현장 마스터와 일보 구분이 반대여도 일보 행의 구분으로 정산한다.
    jest.spyOn(siteService, 'getSites').mockResolvedValue([
      { id: 'contract', name: '도급 현장', siteType: '직영' },
      { id: 'direct', name: '직영 현장', siteType: '도급' }
    ] as never);
    jest.spyOn(teamService, 'getTeams').mockResolvedValue([]);
    jest.spyOn(companyService, 'getCompanies').mockResolvedValue([]);
    const readWorkerRows = jest.spyOn(dailyReportService, 'getWorkerRows');
    const readReports = jest.spyOn(dailyReportService, 'getReportsByRange').mockResolvedValue([
      { siteId: 'contract', siteName: '도급 현장', siteType: '도급', teamId: 'team-1', manDay: 10 },
      { siteId: 'direct', siteName: '직영 현장', siteType: '직영', teamId: 'team-1', manDay: 8 },
      { siteId: 'support', siteName: '지원 현장', siteType: '지원', teamId: 'team-1', manDay: 20 },
      { siteId: 'other', siteName: '다른 팀 현장', siteType: '도급', teamId: 'team-2', manDay: 50 },
      { siteId: 'invoice', siteName: '청구 현장', siteType: '지원', teamId: 'team-1', manDay: 2 },
    ].map(({ manDay, ...site }) => ({
      ...site, id: site.siteId, date: '2026-09-01', responsibleTeamId: site.teamId,
      workers: [{ workerId: site.siteId, name: '검증 작업자', teamId: site.teamId, manDay, unitPrice: 100000,
        salaryModel: site.siteId === 'invoice' ? '일급제' : '월급제' }],
    })) as never);
    jest.spyOn(supportRateService, 'getAllSiteRates').mockResolvedValue([]);
    jest.spyOn(teamSettlementService, 'getSupportRateOverrides').mockResolvedValue({ supportTeamRates: {}, supportAggregateRates: {}, supportSiteRates: {}, teamRates: {}, aggregateRates: {}, siteRates: {} });
    const allocations = jest.spyOn(supportClientSiteAllocationService, 'getAllocationsByMonth').mockResolvedValue([
      { siteId: 'direct', siteName: '직영 현장', settlementAmount: 5000000 }
    ] as never);
    jest.spyOn(accommodationBillingService, 'getBillingDocuments').mockResolvedValue([]);
    jest.spyOn(accommodationAssignmentService, 'getAllAssignments').mockResolvedValue([]);
    jest.spyOn(accommodationService, 'getMonthlyLedger').mockResolvedValue([]);
    jest.spyOn(vehicleBillingService, 'getBillingsByMonth').mockResolvedValue([]);
    jest.spyOn(cardBillingService, 'getBillingsByMonth').mockResolvedValue([]);
    jest.spyOn(teamExpenseLedgerService, 'getClaimsByMonth').mockResolvedValue([]);
    const result = await teamSettlementService.calculateAutoSettlement({ yearMonth: '2026-09', teamId: 'team-1', teamName: '테스트팀', teamIdVariants: new Set(['team-1']) });
    expect(result.sales).toEqual([
      expect.objectContaining({ kind: '도급', manDay: 10, amount: 0, origin: 'daily_report' }),
      expect.objectContaining({ kind: '직영', manDay: 8, amount: 0, origin: 'daily_report' })
    ]);
    expect(result.deductions).toEqual([
      expect.objectContaining({ origin: 'office_expense', amount: 140000, officeExpenseRates: { contract: 10000, direct: 5000 } }),
      expect.objectContaining({ origin: 'daily_advance_invoice', amount: 200000 })
    ]);
    expect(result.sourceSnapshot?.totals).toEqual({ sales: 0, purchases: 0, deductions: 340000, additions: 0, net: -340000 });
    expect(result.sourceSnapshot?.manualContractDirectAmounts).toBe(true);
    expect(readReports).toHaveBeenCalledTimes(1);
    expect(readReports).toHaveBeenCalledWith('2026-09-01', '2026-09-30');
    expect(readWorkerRows).not.toHaveBeenCalled();
    expect(allocations).not.toHaveBeenCalled();
  });

  it('이름이 같은 두 팀의 내부지원은 각 팀 ID로 한 번씩 집계하고 동일 팀의 구형 ID는 제외한다', async () => {
    const teams = ['from', 'to', 'unrelated'].map(id => ({
      id, legacyId: 'old-' + id, name: '동명 검증팀', companyName: '청연이엔지', supportRate: 230000
    }));
    jest.spyOn(teamService, 'getTeams').mockResolvedValue(teams as never);
    jest.spyOn(siteService, 'getSites').mockResolvedValue([]);
    jest.spyOn(companyService, 'getCompanies').mockResolvedValue([]);
    jest.spyOn(manpowerService, 'getWorkers').mockResolvedValue([]);
    jest.spyOn(dailyReportService, 'getReportsByRange').mockResolvedValue([{
      id: 'support', date: '2026-09-05', siteId: 'site', siteName: '가상 현장', siteType: '지원',
      teamId: 'to', responsibleTeamId: 'to', responsibleTeamName: '동명 검증팀', companyName: '청연이엔지',
      workers: ['old-from', 'old-to'].map(teamId => ({
        workerId: 'worker-' + teamId, name: '가상 작업자', teamId, workerTeamName: '동명 검증팀',
        salaryModel: '월급제', unitPrice: 200000, manDay: 1.5
      }))
    }] as never);
    jest.spyOn(supportRateService, 'getAllSiteRates').mockResolvedValue([]);
    jest.spyOn(teamSettlementService, 'getSupportRateOverrides').mockResolvedValue({
      supportTeamRates: {}, supportAggregateRates: {}, supportSiteRates: {}, teamRates: {}, aggregateRates: {}, siteRates: {}
    });
    jest.spyOn(accommodationBillingService, 'getBillingDocuments').mockResolvedValue([]);
    jest.spyOn(vehicleBillingService, 'getBillingsByMonth').mockResolvedValue([]);
    jest.spyOn(cardBillingService, 'getBillingsByMonth').mockResolvedValue([]);
    jest.spyOn(teamExpenseLedgerService, 'getClaimsByMonth').mockResolvedValue([]);
    for (const team of teams) {
      const scope = { yearMonth: '2026-09', teamId: team.id };
      const result = await teamSettlementService.calculateAutoSettlement({
        ...scope, teamName: team.name, teamIdVariants: new Set([team.id, team.legacyId, team.name])
      });
      const details = await teamSettlementService.getSupportSettlementDetailRows(scope);
      expect(result.sales.map(item => item.amount)).toEqual(team.id === 'from' ? [345000] : []);
      expect(result.purchases.map(item => item.amount)).toEqual(team.id === 'to' ? [345000] : []);
      expect(details.map(row => row.amount)).toEqual(team.id === 'unrelated' ? [] : [345000]);
      expect(result.sourceSnapshot?.dailyReports).toHaveLength(team.id === 'unrelated' ? 0 : 1);
    }
  });

  it('직접 입력한 도급·직영 매출을 확정할 때 0원 원천과 비교해 막거나 덮어쓰지 않는다', async () => {
    const fresh = buildDocument(0);
    fresh.sales = [{ id: 'direct', source: 'auto', origin: 'daily_report', kind: '직영', siteName: '검증 현장', manDay: 3, amount: 0 }];
    fresh.sourceSnapshot!.manualContractDirectAmounts = true;
    const entered = { ...fresh, sales: [{ ...fresh.sales[0], amount: 900000, amountOverridden: true }] };
    jest.spyOn(teamService, 'getTeams').mockResolvedValue([{ id: 'team-1', name: '테스트팀' }] as never);
    jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(fresh);
    const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
    const result = await teamSettlementService.saveAndConfirmTeamSettlement(entered);
    expect(result.sales[0]).toMatchObject({ amount: 900000, amountOverridden: true, manDay: 3 });
    expect(result.confirmedAt).toEqual(expect.any(String));
    expect(save).toHaveBeenCalledWith(result);
    await expect(teamSettlementService.saveAndConfirmTeamSettlement(fresh)).rejects.toThrow('sales-amount:direct');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('recalculates automatic expenses immediately before confirmation while preserving manual items', async () => {
    const staleDraft = buildDocument(100_000);
    staleDraft.transactionMemo = '다음 정산 때 확인\n전달사항 유지';
    staleDraft.deductions.push({
      id: 'manual-adjustment',
      source: 'manual',
      origin: 'manual',
      category: '수기 조정',
      amount: 7_000
    });
    const freshAuto = buildDocument(50_000);

    jest.spyOn(teamService, 'getTeams').mockResolvedValue([
      { id: 'team-1', name: '테스트팀' } as never
    ]);
    jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(freshAuto);
    const saveSpy = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);

    const confirmed = await teamSettlementService.saveAndConfirmTeamSettlement(staleDraft, async changes => {
      expect(changes).toEqual(expect.arrayContaining([expect.stringMatching(/차량비.*100,000.*50,000/)]));
      return true;
    });

    expect(teamSettlementService.calculateAutoSettlement).toHaveBeenCalledWith(expect.objectContaining({
      yearMonth: '2026-08',
      teamId: 'team-1'
    }));
    expect(confirmed.deductions).toEqual([
      expect.objectContaining({ id: 'vehicle_billing:2026-08:vehicle-1', amount: 50_000 }),
      expect.objectContaining({ id: 'manual-adjustment', amount: 7_000 })
    ]);
    expect(confirmed.confirmedAt).toEqual(expect.any(String));
    expect(confirmed.transactionMemo).toBe(staleDraft.transactionMemo);
    expect(saveSpy).toHaveBeenCalledWith(confirmed);
  });

  it('재검토를 승인하는 사이 원천이 다시 변경되면 이전에 표시한 금액으로 확정하지 않는다', async () => {
    jest.spyOn(teamService, 'getTeams').mockResolvedValue([{ id: 'team-1', name: '테스트팀' } as never]);
    const calculate = jest.spyOn(teamSettlementService, 'calculateAutoSettlement').mockResolvedValue(buildDocument(50000));
    const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement').mockImplementation(async next => next);
    await expect(teamSettlementService.saveAndConfirmTeamSettlement(buildDocument(100000), async changes => {
      expect(changes).toEqual([expect.stringMatching(/차량비.*100,000.*50,000/)]);
      calculate.mockResolvedValue(buildDocument(30000));
      return true;
    })).rejects.toThrow('다시 조회');
    expect(save).not.toHaveBeenCalled();
  });

  it('fails closed when the vehicle billing source cannot be read', async () => {
    jest.spyOn(manpowerService, 'getWorkers').mockResolvedValue([]);
    jest.spyOn(siteService, 'getSites').mockResolvedValue([]);
    jest.spyOn(teamService, 'getTeams').mockResolvedValue([]);
    jest.spyOn(companyService, 'getCompanies').mockResolvedValue([]);
    jest.spyOn(dailyReportService, 'getReportsByRange').mockResolvedValue([]);
    jest.spyOn(supportRateService, 'getAllSiteRates').mockResolvedValue([]);
    jest.spyOn(teamSettlementService, 'getSupportRateOverrides').mockResolvedValue({
      supportTeamRates: {},
      supportAggregateRates: {},
      supportSiteRates: {},
      teamRates: {},
      aggregateRates: {},
      siteRates: {}
    });
    jest.spyOn(supportClientSiteAllocationService, 'getAllocationsByMonth').mockResolvedValue([]);
    jest.spyOn(accommodationBillingService, 'getBillingDocuments').mockResolvedValue([]);
    const sourceError = new Error('vehicle-source-unavailable');
    const vehicleReadSpy = jest.spyOn(vehicleBillingService, 'getBillingsByMonth').mockRejectedValue(sourceError);
    jest.spyOn(cardBillingService, 'getBillingsByMonth').mockResolvedValue([]);
    jest.spyOn(teamExpenseLedgerService, 'getClaimsByMonth').mockResolvedValue([]);

    await expect(teamSettlementService.calculateAutoSettlement({
      yearMonth: '2026-08',
      teamId: 'team-1',
      teamName: '테스트팀',
      teamIdVariants: new Set(['team-1'])
    })).rejects.toBe(sourceError);
    expect(vehicleReadSpy).toHaveBeenCalledWith('2026-08', { throwOnError: true });
  });
});
