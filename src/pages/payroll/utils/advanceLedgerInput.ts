import type { AdvancePayment } from '../../../services/advancePaymentService';
import { STANDARD_DEDUCTION_FIELDS } from '../constants/payroll.constants';
import type { LedgerManualInput } from '../types/payroll';

const toNumber = (value: unknown): number => {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  if (typeof value === 'string') {
    const parsed = Number(value.replace(/,/g, '').trim());
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return 0;
};

const normalizeLabel = (value: unknown): string => String(value ?? '').replace(/\s+/g, '').trim();

const normalizeTeamName = (value: unknown): string => String(value ?? '')
  .replace(/\(.*?\)/g, '')
  .replace(/\s+/g, '')
  .trim();

const normalizeSalaryModelLabel = (value: unknown): '월급제' | '일급제' | '용역팀' | '' => {
  const normalized = String(value ?? '').trim();
  if (!normalized) return '';
  const lower = normalized.toLowerCase();
  if (normalized.includes('용역') || lower === 'service' || lower.includes('service')) return '용역팀';
  if (normalized.includes('월급') || lower === 'monthly' || lower.includes('monthly')) return '월급제';
  if (normalized.includes('일급') || normalized.includes('일당') || lower === 'daily' || lower.includes('daily')) return '일급제';
  return '';
};

export const pickAdvanceRecordForPayrollRow = (
  records: AdvancePayment[],
  yearMonth: string,
  options: {
    preferredTeamId?: string;
    preferredTeamName?: string;
    preferredSalaryModel?: string;
  } = {}
): AdvancePayment | undefined => {
  const preferredTeamId = String(options.preferredTeamId ?? '').trim();
  const preferredTeamNameKey = normalizeTeamName(options.preferredTeamName);
  const preferredSalaryModel = normalizeSalaryModelLabel(options.preferredSalaryModel);
  // A different pay type cannot consume this row's advance or prevent a legacy team-name match.
  const monthMatched = records.filter(record => {
    if (String(record.yearMonth ?? '') !== yearMonth) return false;
    const salaryModel = normalizeSalaryModelLabel(record.salaryModel);
    return !preferredSalaryModel || !salaryModel || salaryModel === preferredSalaryModel;
  });
  if (monthMatched.length === 0) return undefined;

  const exactTeamIdMatched = preferredTeamId
    ? monthMatched.filter((record) => String(record.teamId ?? '').trim() === preferredTeamId)
    : [];
  const teamNameMatched = preferredTeamNameKey
    ? monthMatched.filter((record) => (
      (!preferredTeamId || !String(record.teamId ?? '').trim()) && normalizeTeamName(record.teamName) === preferredTeamNameKey
    ))
    : [];
  const unscopedLegacyRecords = monthMatched.filter((record) => (
    !String(record.teamId ?? '').trim() && !normalizeTeamName(record.teamName)
  ));

  // A payroll row belongs to the team recorded on that month's daily report.
  // If no advance exists for that team, do not borrow the same worker's record
  // from another team; that made transfers appear in both the former and new team.
  const candidates = preferredTeamId || preferredTeamNameKey
    ? (
      exactTeamIdMatched.length > 0
        ? exactTeamIdMatched
        : (teamNameMatched.length > 0 ? teamNameMatched : unscopedLegacyRecords)
    )
    : (options.preferredTeamId === undefined && options.preferredTeamName === undefined ? monthMatched : unscopedLegacyRecords);

  const salaryMatched = preferredSalaryModel
    ? candidates.filter((record) => normalizeSalaryModelLabel(record.salaryModel) === preferredSalaryModel)
    : [];
  const legacySalaryMatched = preferredSalaryModel
    ? candidates.filter((record) => !normalizeSalaryModelLabel(record.salaryModel))
    : [];
  const salaryScopedCandidates = preferredSalaryModel
    ? (salaryMatched.length > 0 ? salaryMatched : legacySalaryMatched)
    : candidates;
  if (salaryScopedCandidates.length === 0) return undefined;

  const getRecordValueScore = (record: AdvancePayment): number => {
    const standardTotal = STANDARD_DEDUCTION_FIELDS.reduce(
      (sum, { key }) => sum + Math.abs(toNumber(record[key])),
      0
    );
    return Object.values(record.items ?? {}).reduce(
      (sum, value) => sum + Math.abs(toNumber(value)),
      standardTotal
    );
  };

  return salaryScopedCandidates.reduce<AdvancePayment | undefined>((best, current) => {
    if (!best) return current;

    // A correction can reduce or clear an advance. Amount is only a legacy
    // tie-breaker when the records have no distinguishable save time.
    const bestTs = toEpochMillis(best.updatedAt);
    const currentTs = toEpochMillis(current.updatedAt);
    if (currentTs !== bestTs) return currentTs > bestTs ? current : best;

    const bestScore = getRecordValueScore(best);
    const currentScore = getRecordValueScore(current);
    return currentScore > bestScore ? current : best;
  }, undefined);
};

const createEmptySideInput = (): LedgerManualInput['invoice'] => ({
  carry: 0,
  carrySecond: 0,
  currentAdvance: 0,
  currentAdvanceSecond: 0,
  lodging: 0,
  electricity: 0,
  gas: 0,
  water: 0,
  internet: 0,
  management: 0,
  fine: 0,
  other: 0,
});

// Compare values, including normalized defaults added by the ledger component,
// so a refetch replaces loaded values but preserves unsaved user edits.
export const isLedgerManualInputUnchanged = (
  current: LedgerManualInput | undefined,
  loaded: LedgerManualInput | undefined
): boolean => {
  if (!current || !loaded) return current === loaded;
  const fields = Object.keys(createEmptySideInput()) as Array<keyof LedgerManualInput['invoice']>;
  const sameAmounts = (['invoice', 'labor'] as const).every((side) => (
    fields.every((field) => toNumber(current[side]?.[field]) === toNumber(loaded[side]?.[field]))
  ));
  const assignmentKeys = new Set([
    ...Object.keys(current.itemAssignments ?? {}), ...Object.keys(loaded.itemAssignments ?? {}),
  ]);
  return sameAmounts
    && (current.personalMemo ?? '') === (loaded.personalMemo ?? '')
    && (current.assignmentType ?? 'corporate') === (loaded.assignmentType ?? 'corporate')
    && (current.allocationMode ?? 'split') === (loaded.allocationMode ?? 'split')
    && Array.from(assignmentKeys).every((key) => current.itemAssignments?.[key] === loaded.itemAssignments?.[key]);
};

const getMappedItemAmount = (
  record: AdvancePayment,
  deductionLabelMap: Record<string, string>,
  canonicalKey: string,
  canonicalLabel: string
): number => {
  const normalizedTargetLabel = normalizeLabel(canonicalLabel);
  return Object.entries(record.items ?? {}).reduce((sum, [key, rawAmount]) => {
    const isCanonicalKey = key === canonicalKey || (canonicalKey === 'management' && key === 'maintenance');
    const mappedLabel = normalizeLabel(deductionLabelMap[key]);
    if (!isCanonicalKey && mappedLabel !== normalizedTargetLabel) return sum;
    return sum + toNumber(rawAmount);
  }, 0);
};

const normalizeAssignmentKey = (
  key: string,
  deductionLabelMap: Record<string, string>
): string => {
  if (key === 'accommodation') return 'lodging';
  if (key === 'maintenance') return 'management';
  if (key === 'fines') return 'fine';
  if (key === 'other' || normalizeLabel(deductionLabelMap[key]) === normalizeLabel('기타')) return 'other';
  return key;
};

export const buildManualInputFromAdvanceRecord = (
  record: AdvancePayment | undefined,
  deductionLabelMap: Record<string, string> = {}
): LedgerManualInput | undefined => {
  if (!record) return undefined;

  const normalizedItemAssignments = Object.entries(record.itemAssignments ?? {}).reduce<Record<string, 'corporate' | 'labor'>>(
    (acc, [key, value]) => {
      const normalizedKey = normalizeAssignmentKey(key, deductionLabelMap);
      if (normalizedKey) acc[normalizedKey] = value;
      return acc;
    },
    {}
  );

  const getStandardDeductionAmount = (key: 'privateRoom' | 'gloves' | 'deposit'): number => {
    const directAmount = toNumber(record[key]);
    return directAmount !== 0 ? directAmount : toNumber(record.items?.[key]);
  };
  const legacyOtherDeduction =
    getStandardDeductionAmount('privateRoom')
    + getStandardDeductionAmount('gloves')
    + getStandardDeductionAmount('deposit');

  if (!normalizedItemAssignments.other) {
    const mergedAssignments = ['privateRoom', 'gloves', 'deposit']
      .map((key) => record.itemAssignments?.[key])
      .filter((value): value is 'corporate' | 'labor' => value === 'corporate' || value === 'labor');
    if (mergedAssignments.length > 0 && mergedAssignments.every((value) => value === mergedAssignments[0])) {
      normalizedItemAssignments.other = mergedAssignments[0];
    }
  }

  return {
    invoice: {
      ...createEmptySideInput(),
      carry: toNumber(record.items?.corporateAdvance1),
      carrySecond: toNumber(record.items?.corporateAdvance2 ?? record.items?.carrySecond),
      currentAdvance: toNumber(record.items?.corporateAdvance3 ?? record.items?.currentAdvance),
      currentAdvanceSecond: toNumber(record.items?.corporateAdvance4 ?? record.items?.currentAdvanceSecond),
      lodging: toNumber(record.accommodation),
      electricity: toNumber(record.electricity),
      gas: toNumber(record.gas),
      water: toNumber(record.water),
    },
    labor: {
      ...createEmptySideInput(),
      carry: toNumber(record.items?.laborAdvance1),
      carrySecond: toNumber(record.items?.laborAdvance2),
      currentAdvance: toNumber(record.items?.laborAdvance3),
      currentAdvanceSecond: toNumber(record.items?.laborAdvance4),
      internet: toNumber(record.internet),
      management: getMappedItemAmount(record, deductionLabelMap, 'management', '관리비'),
      fine: toNumber(record.fines),
      other: getMappedItemAmount(record, deductionLabelMap, 'other', '기타') + legacyOtherDeduction,
    },
    personalMemo: String(record.memo ?? ''),
    assignmentType: record.assignmentType === 'corporate' ? 'corporate' : 'labor',
    itemAssignments: normalizedItemAssignments,
  };
};

const toEpochMillis = (value: unknown): number => {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value.getTime() : 0;
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  if (!value || typeof value !== 'object') return 0;

  const timestamp = value as {
    toMillis?: () => number;
    toDate?: () => Date;
    seconds?: number;
    _seconds?: number;
    nanoseconds?: number;
    _nanoseconds?: number;
  };
  if (typeof timestamp.toMillis === 'function') return toNumber(timestamp.toMillis());
  if (typeof timestamp.toDate === 'function') return toEpochMillis(timestamp.toDate());

  const seconds = toNumber(timestamp.seconds ?? timestamp._seconds);
  const nanoseconds = toNumber(timestamp.nanoseconds ?? timestamp._nanoseconds);
  return seconds > 0 ? (seconds * 1000) + Math.floor(nanoseconds / 1_000_000) : 0;
};

const mergeNewSourceValuesIntoDraft = (
  advanceInput: LedgerManualInput,
  draftInput: LedgerManualInput
): LedgerManualInput => {
  const mergeSide = (side: 'invoice' | 'labor'): LedgerManualInput['invoice'] => {
    const source = { ...createEmptySideInput(), ...(advanceInput[side] ?? {}) };
    const draft = { ...createEmptySideInput(), ...(draftInput[side] ?? {}) };
    return Object.fromEntries(
      Object.keys(source).map((key) => {
        const field = key as keyof LedgerManualInput['invoice'];
        const draftAmount = toNumber(draft[field]);
        return [field, draftAmount !== 0 ? draftAmount : toNumber(source[field])];
      })
    ) as unknown as LedgerManualInput['invoice'];
  };

  return {
    ...advanceInput,
    ...draftInput,
    invoice: mergeSide('invoice'),
    labor: mergeSide('labor'),
    personalMemo: String(draftInput.personalMemo ?? '').trim()
      ? draftInput.personalMemo
      : advanceInput.personalMemo,
    itemAssignments: {
      ...(advanceInput.itemAssignments ?? {}),
      ...(draftInput.itemAssignments ?? {}),
    },
  };
};

export const resolveInitialLedgerManualInput = (params: {
  advanceInput?: LedgerManualInput;
  advanceUpdatedAt?: unknown;
  settlementInput?: LedgerManualInput;
  settlementUpdatedAt?: unknown;
  settlementStatus?: string;
}): LedgerManualInput | undefined => {
  const { advanceInput, settlementInput } = params;
  if (!settlementInput) return advanceInput;
  if (!advanceInput) return settlementInput;

  const status = String(params.settlementStatus ?? 'draft').trim();
  if (status !== 'draft') return settlementInput;

  const advanceUpdatedAt = toEpochMillis(params.advanceUpdatedAt);
  const settlementUpdatedAt = toEpochMillis(params.settlementUpdatedAt);
  // Older saves flattened serverTimestamp() into an unreadable plain object.
  // Recover that known corruption from the dated source, including decreases
  // and zero, while retaining the fallback for genuinely undated legacy drafts.
  const hasBrokenServerTimestamp = Boolean(
    params.settlementUpdatedAt && typeof params.settlementUpdatedAt === 'object'
    && (params.settlementUpdatedAt as { _methodName?: unknown })._methodName === 'serverTimestamp'
  );
  if (advanceUpdatedAt > 0 && (settlementUpdatedAt > 0 || hasBrokenServerTimestamp)) {
    if (advanceUpdatedAt <= settlementUpdatedAt) return settlementInput;
    // Only the payroll screen records the row's allocation choice.
    if (!settlementInput.allocationMode) return advanceInput;
    return {
      ...advanceInput,
      allocationMode: settlementInput.allocationMode,
      assignmentType: settlementInput.assignmentType ?? advanceInput.assignmentType,
    };
  }

  // Legacy drafts may not have timestamps. Preserve existing draft edits while
  // filling fields that were subsequently added in advance management.
  return mergeNewSourceValuesIntoDraft(advanceInput, settlementInput);
};
