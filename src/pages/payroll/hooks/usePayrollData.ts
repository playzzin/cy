import { useState, useEffect, useCallback, useRef } from 'react';
import { dailyReportService } from '../../../services/dailyReportService';
import { manpowerService } from '../../../services/manpowerService';
import { siteService } from '../../../services/siteService';
import { teamService } from '../../../services/teamService';
import {
  payrollConfigService,
  DEFAULT_ADVANCE_ITEM_LABELS,
  AdvanceItemLabelsConfig,
} from '../../../services/payrollConfigService';
import { advancePaymentService, AdvancePayment } from '../../../services/advancePaymentService';
import { PaymentData, MonthlyAdvanceLedgerRow, DeductionBreakdown, WorkerWorkEntry, DeductionLine } from '../types/payroll';
import { STANDARD_DEDUCTION_FIELDS } from '../constants/payroll.constants';
import { validatePayrollAccount } from '../utils/payrollAccountValidation';
import { resolvePayrollBankCode } from '../utils/payrollBankCode';
import { createPayrollDirectory, forEachPayrollAttendance, normalizeSalaryModelLabel, normalizeTeamName, toNumber, type PayrollAttendance } from '../utils/payrollAttendance';
import {
  buildManualInputFromAdvanceRecord,
  pickAdvanceRecordForPayrollRow,
} from '../utils/advanceLedgerInput';

// Helper: Build month range [YYYY-MM, ...]
const buildMonthRange = (rangeStart: string, rangeEnd: string): string[] => {
  const safeStart = (rangeStart ?? '').trim();
  const safeEnd = (rangeEnd ?? '').trim();
  if (!safeStart || !safeEnd) return [];

  const compareYearMonth = (a: string, b: string): number => {
    const left = (a ?? '').trim();
    const right = (b ?? '').trim();
    if (left === right) return 0;
    return left < right ? -1 : 1;
  };

  const shiftYearMonth = (yearMonth: string, diffMonths: number): string => {
    const [yStr, mStr] = yearMonth.split('-');
    const y = Number(yStr);
    const m = Number(mStr);
    const safe = new Date(Number.isFinite(y) ? y : new Date().getFullYear(), (Number.isFinite(m) ? m : 1) - 1, 1);
    safe.setMonth(safe.getMonth() + diffMonths);
    const yyyy = String(safe.getFullYear());
    const mm = String(safe.getMonth() + 1).padStart(2, '0');
    return `${yyyy}-${mm}`;
  };

  const from = compareYearMonth(safeStart, safeEnd) <= 0 ? safeStart : safeEnd;
  const to = compareYearMonth(safeStart, safeEnd) <= 0 ? safeEnd : safeStart;

  const result: string[] = [];
  let cursor = from;
  for (let i = 0; i < 240; i += 1) {
    result.push(cursor);
    if (cursor === to) break;
    cursor = shiftYearMonth(cursor, 1);
  }
  return result;
};

// Helper: Deduplicate advance records by team
const deduplicateAdvanceRecords = (records: AdvancePayment[]): AdvancePayment[] => {
  const map = new Map<string, AdvancePayment>();
  records.forEach((record) => {
    const teamKey = (record.teamId ?? '').trim() || '__no_team__';
    const salaryKey = normalizeSalaryModelLabel(record.salaryModel) || '__legacy_salary__';
    const currentScore = toNumber(record.totalDeduction);
    const prev = map.get(`${teamKey}__${salaryKey}`);
    const prevScore = toNumber(prev?.totalDeduction);
    if (!prev || currentScore >= prevScore) {
      map.set(`${teamKey}__${salaryKey}`, record);
    }
  });
  return Array.from(map.values());
};

const createEmptyDeductionBreakdown = (): DeductionBreakdown => ({
  standardLines: [],
  additionalLines: [],
  pension: 0,
  health: 0,
  longterm: 0,
  employment: 0,
  incomeTax: 0,
  residentTax: 0,
  businessIncomeTax: 0,
  businessResidentTax: 0,
  total: 0,
  hasData: false,
});

const ITEM_KEY_LABEL_FALLBACKS: Record<string, string> = {
  management: '관리비',
  maintenance: '관리비',
  other: '기타',
  carrySecond: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance2,
  currentAdvance: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance3,
  currentAdvanceSecond: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance4,
  corporateAdvance1: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance1,
  corporateAdvance2: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance2,
  corporateAdvance3: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance3,
  corporateAdvance4: DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance4,
  laborAdvance1: DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance1,
  laborAdvance2: DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance2,
  laborAdvance3: DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance3,
  laborAdvance4: DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance4,
};

const buildDeductionLabelMap = (
  config: { deductionItems?: Array<{ id?: string; label?: string }>; advanceItemLabels?: Partial<AdvanceItemLabelsConfig> } | null | undefined
): Record<string, string> => {
  const base = STANDARD_DEDUCTION_FIELDS.reduce<Record<string, string>>((acc, { key, label }) => {
    acc[key] = label;
    return acc;
  }, { ...ITEM_KEY_LABEL_FALLBACKS });

  (config?.deductionItems ?? []).forEach((item) => {
    const safeId = String(item?.id ?? '').trim();
    if (!safeId) return;
    const safeLabel = String(item?.label ?? '').trim();
    base[safeId] = safeLabel || safeId;
  });

  const advanceLabels = {
    ...DEFAULT_ADVANCE_ITEM_LABELS,
    ...(config?.advanceItemLabels ?? {}),
  };

  base.corporateAdvance1 = String(advanceLabels.corporateAdvance1 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance1;
  base.corporateAdvance2 = String(advanceLabels.corporateAdvance2 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance2;
  base.corporateAdvance3 = String(advanceLabels.corporateAdvance3 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance3;
  base.corporateAdvance4 = String(advanceLabels.corporateAdvance4 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.corporateAdvance4;
  base.laborAdvance1 = String(advanceLabels.laborAdvance1 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance1;
  base.laborAdvance2 = String(advanceLabels.laborAdvance2 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance2;
  base.laborAdvance3 = String(advanceLabels.laborAdvance3 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance3;
  base.laborAdvance4 = String(advanceLabels.laborAdvance4 ?? '').trim() || DEFAULT_ADVANCE_ITEM_LABELS.laborAdvance4;

  return base;
};

const buildDeductionBreakdownFromRecords = (
  records: AdvancePayment[],
  deductionLabelMap: Record<string, string> = {}
): DeductionBreakdown => {
  if (!records || records.length === 0) {
    return createEmptyDeductionBreakdown();
  }

  const deduped = deduplicateAdvanceRecords(records);
  const standardLines: DeductionLine[] = [];

  STANDARD_DEDUCTION_FIELDS.forEach(({ key, label }: { key: string; label: string }) => {
    const sum = deduped.reduce((acc, record) => acc + toNumber((record as any)[key]), 0);
    if (sum !== 0) {
      standardLines.push({ label, amount: sum });
    }
  });

  const additionalTotals = new Map<string, number>();
  deduped.forEach((record) => {
    Object.entries(record.items ?? {}).forEach(([itemLabel, rawAmount]) => {
      const amount = toNumber(rawAmount);
      if (amount === 0) return;
      additionalTotals.set(itemLabel, (additionalTotals.get(itemLabel) ?? 0) + amount);
    });
  });

  const additionalLines: DeductionLine[] = Array.from(additionalTotals.entries())
    .map(([labelKey, amount]) => {
      const friendlyLabel = deductionLabelMap[labelKey] ?? labelKey;
      return { label: friendlyLabel, amount };
    })
    .sort((a, b) => b.amount - a.amount);

  const totalStandard = standardLines.reduce((sum, line) => sum + line.amount, 0);
  const totalAdditional = additionalLines.reduce((sum, line) => sum + line.amount, 0);
  const total = totalStandard + totalAdditional;

  return {
    ...createEmptyDeductionBreakdown(),
    standardLines,
    additionalLines,
    total,
    hasData: standardLines.length > 0 || additionalLines.length > 0,
  };
};

const EMPTY_PAYMENTS: PaymentData[] = [];
const EMPTY_LEDGER_ROWS: MonthlyAdvanceLedgerRow[] = [];

export const usePayrollData = (
  startMonth: string,
  endMonth: string,
  options: {
    selectedTeamId?: string;
    selectedWorkerId?: string;
  } = {}
) => {
  const { selectedTeamId, selectedWorkerId } = options;
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const scopeKey = JSON.stringify([startMonth, endMonth, selectedTeamId, selectedWorkerId]);
  const [loadedScopeKey, setLoadedScopeKey] = useState<string | null>(null);
  const [paymentData, setPaymentData] = useState<PaymentData[]>([]);
  const [basePaymentData, setBasePaymentData] = useState<PaymentData[]>([]);
  const [ledgerRowsData, setLedgerRowsData] = useState<MonthlyAdvanceLedgerRow[]>([]);
  const [errorCount, setErrorCount] = useState(0);
  const fetchSequenceRef = useRef(0);

  const validateItem = useCallback(validatePayrollAccount, []);

  const fetchData = useCallback(async () => {
    const sequence = ++fetchSequenceRef.current;
    const months = buildMonthRange(startMonth, endMonth);
    if (months.length === 0) {
      setPaymentData([]);
      setBasePaymentData([]);
      setLedgerRowsData([]);
      setErrorCount(0);
      setLoadError('조회할 급여 기간을 선택해 주세요.');
      setLoadedScopeKey(scopeKey);
      setLoading(false);
      return;
    }

    setLoading(true);
    setLoadError(null);
    try {
      // 1. 기초 데이터 페칭
      const [allWorkers, allSites, allTeams, config] = await Promise.all([
        manpowerService.getWorkers(),
        siteService.getSites(),
        teamService.getTeams(),
        payrollConfigService.getConfig()
      ]);
      if (sequence !== fetchSequenceRef.current) return;
      const deductionLabelMap = buildDeductionLabelMap(config);

      const directory = createPayrollDirectory(allWorkers, allSites, allTeams);
      const { workerMap, teamMap, resolveWorkerCanonicalId, resolveTeamCanonicalId } = directory;

      // 2. 월별 리포트 및 가불금 데이터 페칭
      const [endYear, endMonthNum] = endMonth.split('-');
      const safeStartDate = `${startMonth}-01`;
      const lastDay = new Date(Number(endYear), Number(endMonthNum), 0).getDate();
      const safeEndDate = `${endMonth}-${String(lastDay).padStart(2, '0')}`;

      const [monthlyReports, advances] = await Promise.all([
        dailyReportService.getReportsByRange(safeStartDate, safeEndDate),
        Promise.all(months.map(async (m) => {
          const [y, mm] = m.split('-').map(Number);
          return await advancePaymentService.getAdvancePaymentsByYearMonth(y, mm);
        })).then(results => results.flat())
      ]);

      const advanceByWorkerTeamKey = new Map<string, AdvancePayment[]>();
      const advanceByWorkerTeamNameKey = new Map<string, AdvancePayment[]>();
      const advanceListByWorkerId = new Map<string, AdvancePayment[]>();
      advances.forEach((item) => {
          const rawWorkerId = String(item.workerId ?? '').trim();

          const workerId = resolveWorkerCanonicalId(item.workerId);
          const teamId = resolveTeamCanonicalId(item.teamId);
          if (!workerId) {
            return;
          }
        const normalizedItem =
          workerId === String(item.workerId ?? '').trim() && teamId === String(item.teamId ?? '').trim()
            ? item
            : { ...item, workerId, teamId };
        if (teamId) {
          const key = `${workerId}__${teamId}`;
          advanceByWorkerTeamKey.set(key, [...(advanceByWorkerTeamKey.get(key) ?? []), normalizedItem]);
        }
        const normalizedTeamNameKey = normalizeTeamName(normalizedItem.teamName || teamMap.get(teamId)?.name);
        if (normalizedTeamNameKey) {
          const nameKey = `${workerId}__${normalizedTeamNameKey}`;
          advanceByWorkerTeamNameKey.set(nameKey, [...(advanceByWorkerTeamNameKey.get(nameKey) ?? []), normalizedItem]);
        }
        advanceListByWorkerId.set(workerId, [...(advanceListByWorkerId.get(workerId) ?? []), normalizedItem]);
      });

      const getAdvanceCandidates = (params: {
        workerId: string;
        teamId?: string;
        teamName?: string;
      }): AdvancePayment[] => {
        const safeWorkerId = String(params.workerId ?? '').trim();
        if (!safeWorkerId) return [];

        const collected: AdvancePayment[] = [];
        const seen = new Set<string>();
        const pushUnique = (items: AdvancePayment[]) => {
          items.forEach((item) => {
            const key = String(item.id ?? `${item.teamId ?? ''}__${item.workerId ?? ''}__${item.yearMonth ?? ''}`).trim();
            if (seen.has(key)) return;
            seen.add(key);
            collected.push(item);
          });
        };

        const safeTeamId = String(params.teamId ?? '').trim();
        if (safeTeamId) {
          pushUnique(advanceByWorkerTeamKey.get(`${safeWorkerId}__${safeTeamId}`) ?? []);
        }

        const normalizedTeamNameKey = normalizeTeamName(params.teamName);
        if (normalizedTeamNameKey) {
          pushUnique(advanceByWorkerTeamNameKey.get(`${safeWorkerId}__${normalizedTeamNameKey}`) ?? []);
        }

        pushUnique(advanceListByWorkerId.get(safeWorkerId) ?? []);
        return collected;
      };

      // 4. 집계 로직
      type WorkerAggregate = {
        workerId: string;
        workerName: string;
        companyId: string;
        companyName: string;
        salaryModel: '월급제' | '일급제' | '용역팀';
        manDay: number;
        teamId: string;
        teamName: string;
        totalAmount: number;
        laborGrossAmount: number;
        invoiceGrossAmount: number;
        laborManDay: number;
        invoiceManDay: number;
        unitPrices: number[];
        workEntries: WorkerWorkEntry[];
        month: string;
      };

      const workerAggregates: Record<string, WorkerAggregate> = {};
      const ledgerWorkerAggregates: Record<string, WorkerAggregate> = {};

      const mergeAggregate = (bucket: Record<string, WorkerAggregate>, key: string, params: PayrollAttendance) => {
        if (!bucket[key]) {
          bucket[key] = {
            workerId: params.workerId,
            workerName: params.workerName,
            companyId: params.companyId,
            companyName: params.companyName,
            salaryModel: params.salaryModel,
            manDay: 0,
            teamId: params.teamId,
            teamName: params.teamName,
            totalAmount: 0,
            laborGrossAmount: 0,
            invoiceGrossAmount: 0,
            laborManDay: 0,
            invoiceManDay: 0,
            unitPrices: [],
            workEntries: [],
            month: params.month,
          };
        }
        const target = bucket[key];
        if (!target.workerName && params.workerName) {
          target.workerName = params.workerName;
        }
        const entryAmount = params.manDay * params.unitPrice;
        target.manDay += params.manDay;
        target.totalAmount += entryAmount;
        if (params.isLabor) {
          target.laborGrossAmount += entryAmount;
          target.laborManDay += params.manDay;
        } else {
          target.invoiceGrossAmount += entryAmount;
          target.invoiceManDay += params.manDay;
        }
        if (!target.unitPrices.includes(params.unitPrice)) target.unitPrices.push(params.unitPrice);
        target.workEntries.push({
          date: params.reportDate,
          siteId: params.siteId || '',
          siteName: params.siteName,
          constructorCompanyId: params.constructorCompanyId,
          constructorCompanyName: params.constructorCompanyName,
          clientCompanyId: params.clientCompanyId,
          isLaborSite: params.isLabor,
          manDay: params.manDay,
          unitPrice: params.unitPrice,
          amount: entryAmount,
          paymentMethod: params.paymentMethod
        });
      };

      forEachPayrollAttendance(monthlyReports, directory, months, row => {
        const key = `${row.month}__${row.workerId}__${row.teamId}__${row.salaryModel}`;
        mergeAggregate(workerAggregates, key, row);
        mergeAggregate(ledgerWorkerAggregates, key, row);
      }, selectedTeamId, selectedWorkerId);

      // 5. 최종 가공
      const processedPaymentData: PaymentData[] = [];
      let errs = 0;

      Object.values(workerAggregates).forEach(agg => {
        const w = workerMap.get(agg.workerId);
        if (!w) return;

        const grossAmount = agg.totalAmount;
        const unitPrice = agg.unitPrices.length === 1 ? agg.unitPrices[0] : (agg.manDay > 0 ? Math.round(grossAmount / agg.manDay) : (w.unitPrice || 0));
        
        const bankName = w.bankName || '';
        const bankCode = resolvePayrollBankCode(bankName);
        const accountNumber = w.accountNumber || '';
        const accountHolder = w.accountHolder || '';

        const canonicalTeamId =
          agg.teamId.startsWith('unresolved:') || agg.teamId === 'no-team'
            ? ''
            : resolveTeamCanonicalId(agg.teamId);
        const advanceCandidates = getAdvanceCandidates({
          workerId: agg.workerId,
          teamId: canonicalTeamId,
          teamName: agg.teamName || w?.teamName,
        });
        const selectedAdvanceRecord = pickAdvanceRecordForPayrollRow(
          advanceCandidates,
          agg.month,
          {
            preferredTeamId: canonicalTeamId,
            preferredTeamName: agg.teamName || w?.teamName,
            preferredSalaryModel: agg.salaryModel,
          }
        );

        const deductionBreakdown = selectedAdvanceRecord
          ? buildDeductionBreakdownFromRecords([selectedAdvanceRecord], deductionLabelMap)
          : createEmptyDeductionBreakdown();
        const totalDeduction = deductionBreakdown.total;
        const netAmount = grossAmount - totalDeduction;

        const laborProp = grossAmount > 0 ? agg.laborGrossAmount / grossAmount : 0;
        const laborNetAmount = Math.round(netAmount * laborProp);
        const invoiceNetAmount = netAmount - laborNetAmount;

        const validation = validateItem({ bankName, bankCode, accountNumber, accountHolder });
        if (!validation.isValid) errs++;

        processedPaymentData.push({
          id: `${agg.month}__${agg.workerId}__${agg.teamId}__${agg.salaryModel}`,
          workerId: agg.workerId,
          workerName: agg.workerName || w.name || '',
          idNumber: w.idNumber || '',
          companyId: agg.companyId,
          companyName: agg.companyName,
          teamId: agg.teamId,
          teamName: agg.teamName,
          month: agg.month,
          totalManDay: agg.manDay,
          unitPrice,
          grossAmount,
          laborGrossAmount: agg.laborGrossAmount,
          invoiceGrossAmount: agg.invoiceGrossAmount,
          laborManDay: agg.laborManDay,
          invoiceManDay: agg.invoiceManDay,
          totalDeduction,
          totalAmount: netAmount,
          laborNetAmount,
          invoiceNetAmount,
          bankName,
          bankCode,
          accountNumber,
          accountHolder,
          displayContent: '월급',
          workEntries: agg.workEntries.sort((a, b) => a.date.localeCompare(b.date)),
          deductionBreakdown,
          taxBreakdown: createEmptyDeductionBreakdown(),
          taxRateSnapshot: {
            pensionRate: config?.insuranceConfig.pensionRate || 0,
            healthRate: config?.insuranceConfig.healthRate || 0,
            longtermRate: config?.insuranceConfig.careRateOfHealth || 0,
            employmentRate: config?.insuranceConfig.employmentRate || 0,
            incomeTaxRate: config?.insuranceConfig.withholdingIncomeTaxRate || 0,
            residentTaxRate: config?.insuranceConfig.withholdingResidentTaxRate || 0
          },
          isValid: validation.isValid,
          errors: validation.errors
        });
      });

      const processedLedgerRows: MonthlyAdvanceLedgerRow[] = Object.values(ledgerWorkerAggregates).map(agg => {
        const w = workerMap.get(agg.workerId);
        const grossAmount = agg.totalAmount;
        const unitPrice = agg.unitPrices.length === 1 ? agg.unitPrices[0] : (agg.manDay > 0 ? Math.round(grossAmount / agg.manDay) : (w?.unitPrice || 0));

        const canonicalTeamId =
          agg.teamId.startsWith('unresolved:') || agg.teamId === 'no-team'
            ? ''
            : resolveTeamCanonicalId(agg.teamId);
        const advanceCandidates = getAdvanceCandidates({
          workerId: agg.workerId,
          teamId: canonicalTeamId,
          teamName: agg.teamName || w?.teamName,
        });
        const selectedAdvanceRecord = pickAdvanceRecordForPayrollRow(
          advanceCandidates,
          agg.month,
          {
            preferredTeamId: canonicalTeamId,
            preferredTeamName: agg.teamName || w?.teamName,
            preferredSalaryModel: agg.salaryModel,
          }
        );
        const manual = buildManualInputFromAdvanceRecord(selectedAdvanceRecord, deductionLabelMap);

        const rowKey = `${agg.month}__${agg.workerId}__${agg.teamId}__${agg.salaryModel}`;
        return {
          id: rowKey,
          rowKey,
          month: agg.month,
          teamId: agg.teamId,
          teamName: agg.teamName,
          workerId: agg.workerId,
          workerName: agg.workerName || w?.name || '',
          salaryModel: agg.salaryModel,
          invoiceManDay: agg.invoiceManDay,
          laborManDay: agg.laborManDay,
          unitPrice,
          invoiceGrossAmount: agg.invoiceGrossAmount,
          laborGrossAmount: agg.laborGrossAmount,
          workEntries: agg.workEntries.sort((a, b) => a.date.localeCompare(b.date)),
          amount: agg.totalAmount,
          date: agg.month,
          type: '월급',
          assignmentType: selectedAdvanceRecord?.assignmentType ?? manual?.assignmentType ?? 'labor',
          manual,
          sourceManualUpdatedAt: selectedAdvanceRecord?.updatedAt,
        };
      });

      // 월/팀 변경과 연속 조회가 겹쳐도 마지막 요청만 화면 상태를 갱신한다.
      if (sequence !== fetchSequenceRef.current) return;
      setPaymentData(processedPaymentData);
      setBasePaymentData(processedPaymentData);
      setLedgerRowsData(processedLedgerRows);
      setErrorCount(errs);
      setLoadedScopeKey(scopeKey);
      console.log('Data fetched successfully');
    } catch (error) {
      if (sequence === fetchSequenceRef.current) {
        console.error('Error fetching payroll data:', error);
        setPaymentData([]);
        setBasePaymentData([]);
        setLedgerRowsData([]);
        setErrorCount(0);
        setLoadedScopeKey(scopeKey);
        setLoadError('급여 자료를 불러오지 못했습니다. 다시 조회해 주세요.');
      }
    } finally {
      if (sequence === fetchSequenceRef.current) setLoading(false);
    }
  }, [startMonth, endMonth, selectedTeamId, selectedWorkerId, scopeKey, validateItem]);

  useEffect(() => {
    fetchData();
    return () => { fetchSequenceRef.current += 1; };
  }, [fetchData]);

  return {
    loading: loading || loadedScopeKey !== scopeKey,
    loadError: loadedScopeKey === scopeKey ? loadError : null,
    paymentData: loadedScopeKey === scopeKey ? paymentData : EMPTY_PAYMENTS,
    basePaymentData: loadedScopeKey === scopeKey ? basePaymentData : EMPTY_PAYMENTS,
    setPaymentData,
    ledgerRowsData: loadedScopeKey === scopeKey ? ledgerRowsData : EMPTY_LEDGER_ROWS,
    errorCount,
    refetch: fetchData
  };
};
