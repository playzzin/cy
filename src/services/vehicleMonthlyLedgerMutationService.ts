import { vehicleService } from './vehicleService';
import { isRepairLedgerExpense } from '../features/vehicle-repairs/expenses';
import { supportWriteOperationLogService } from './supportWriteOperationLogService';
import { getErrorMessage, reportSupportWriteError, SUPPORT_WRITE_RETRY_USER_MESSAGE } from '../utils/supportWriteErrorReporting';
import type {
  Vehicle,
  VehicleExpenseRecord,
  VehicleExpenseType,
  VehicleFineChargeTarget,
  VehicleFineDriverBillingTarget
} from '../types/vehicle';
import type { CreateSupportWriteOperationLogInput } from '../types/supportWriteOperation';

const normalizeKey = (value: unknown): string => String(value ?? '').trim();

const parseYmdDate = (value?: string | null): Date | null => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? '').trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return date;
};

export interface VehicleMonthlyLedgerMutationSegment {
  startDate: string;
  endDate: string;
}

export interface VehicleMonthlyLedgerMutationRow {
  id: string;
  vehicle: Pick<Vehicle, 'id' | 'licensePlate'>;
  segment: VehicleMonthlyLedgerMutationSegment;
  amounts: Partial<Record<VehicleExpenseType, number>>;
  fineChargeTarget: VehicleFineChargeTarget;
  fineDriverBillingTarget?: VehicleFineDriverBillingTarget;
  note?: string;
}

export interface VehicleMonthlyLedgerVisibleRow<TRow extends VehicleMonthlyLedgerMutationRow> {
  row: TRow;
}

export interface VehicleMonthlyLedgerMutationDependencies {
  applyExpenseChanges: (params: {
    upserts: Array<Partial<VehicleExpenseRecord> & { id: string }>;
    expectedFines: VehicleExpenseRecord[];
    cancelIds: string[];
    operationId?: string;
  }) => Promise<void>;
  recordOperation: (input: CreateSupportWriteOperationLogInput) => Promise<unknown>;
  resolveFineSources: (ids: string[]) => Promise<Array<{ expenseId: string; notices: VehicleExpenseRecord[] }>>;
}

export interface VehicleMonthlyLedgerSaveInput<TRow extends VehicleMonthlyLedgerMutationRow> {
  yearMonth: string;
  visibleRows: Array<VehicleMonthlyLedgerVisibleRow<TRow>>;
  originalExpenses: VehicleExpenseRecord[];
  expenseTypes: VehicleExpenseType[];
  operationId?: string;
  dependencies?: Partial<VehicleMonthlyLedgerMutationDependencies>;
}

export interface VehicleMonthlyLedgerSaveResult {
  operationId: string;
  upsertedExpenseCount: number;
  cancelledExpenseCount: number;
  expenseUpsertIds: string[];
  expenseCancelIds: string[];
}

const defaultDependencies: VehicleMonthlyLedgerMutationDependencies = {
  applyExpenseChanges: (params) => vehicleService.applyVehicleExpenseChanges(params),
  recordOperation: (input) => supportWriteOperationLogService.recordOperation(input),
  resolveFineSources: async (ids) => (await import('./vehicleFineImportService')).vehicleFineImportService.getDetails(ids, false)
};

const buildDependencies = (
  dependencies: Partial<VehicleMonthlyLedgerMutationDependencies> | undefined
): VehicleMonthlyLedgerMutationDependencies => ({
  ...defaultDependencies,
  ...(dependencies ?? {})
});

const sanitizeIdPart = (value: unknown): string => {
  const text = normalizeKey(value);
  const safe = text
    .replace(/[/#[\]?]/g, '_')
    .replace(/\s+/g, '_')
    .replace(/[^0-9A-Za-z가-힣_.:-]/g, '_');
  return safe || 'blank';
};

const buildExpenseId = (
  yearMonth: string,
  row: VehicleMonthlyLedgerMutationRow,
  type: VehicleExpenseType
): string => [
  'vehicle-ledger',
  yearMonth,
  row.vehicle.id,
  row.segment.startDate || `${yearMonth}-01`,
  row.segment.endDate || row.segment.startDate || `${yearMonth}-01`,
  type,
  type === 'FINE' ? row.fineChargeTarget : 'default'
].map(sanitizeIdPart).join('__');

const buildDefaultOperationId = (yearMonth: string): string => `vehicle-monthly-ledger:${yearMonth}`;

// Match vehicleExpenseSchema and the server's explicitSourceIds limit per ledger row.
const MAX_FINE_SOURCE_IDS = 200;

const uniqueIds = (ids: unknown[]): string[] => Array.from(new Set(
  ids.map((id) => String(id ?? '').trim()).filter(Boolean)
));

const recordOperationSafely = async (
  recordOperation: VehicleMonthlyLedgerMutationDependencies['recordOperation'],
  input: CreateSupportWriteOperationLogInput
): Promise<void> => {
  try {
    await recordOperation(input);
  } catch (error) {
    try {
      reportSupportWriteError(error, { domain: 'vehicle', status: 'record-failed' });
    } catch { /* Diagnostics must not change the financial outcome. */ }
  }
};

const validateSaveInput = <TRow extends VehicleMonthlyLedgerMutationRow>(
  input: Pick<VehicleMonthlyLedgerSaveInput<TRow>, 'yearMonth' | 'visibleRows' | 'expenseTypes'>
): void => {
  if (!/^\d{4}-\d{2}$/.test(String(input.yearMonth ?? '').trim())) {
    throw new Error('invalid-year-month');
  }

  if (input.expenseTypes.length === 0) {
    throw new Error('expense-types-required');
  }

  input.visibleRows.forEach(({ row }) => {
    if (!normalizeKey(row.vehicle.id)) throw new Error('vehicle-id-required');
    if (!normalizeKey(row.vehicle.licensePlate)) throw new Error('vehicle-plate-required');

    const start = parseYmdDate(row.segment.startDate);
    const end = parseYmdDate(row.segment.endDate);
    if (!start || !end || end.getTime() < start.getTime()) {
      throw new Error(`invalid-ledger-period:${row.id}`);
    }

    input.expenseTypes.forEach((type) => {
      const amount = row.amounts[type] ?? 0;
      if (!Number.isFinite(amount) || amount < 0) {
        throw new Error(`invalid-expense-amount:${row.id}:${type}`);
      }
    });
  });
};

export const saveVehicleMonthlyLedgerMutation = async <TRow extends VehicleMonthlyLedgerMutationRow>({
  yearMonth,
  visibleRows,
  originalExpenses,
  expenseTypes,
  operationId,
  dependencies
}: VehicleMonthlyLedgerSaveInput<TRow>): Promise<VehicleMonthlyLedgerSaveResult> => {
  const deps = buildDependencies(dependencies);
  const resolvedOperationId = operationId || buildDefaultOperationId(yearMonth);
  let attemptedAffectedDocumentIds: string[] = [];

  try {
  validateSaveInput({ yearMonth, visibleRows, expenseTypes });

  // Persist the source ledger first so automatic billing can be rebuilt from
  // the committed records instead of the editable screen snapshot. The caller
  // must complete settlement/billing protection checks before invoking this.
  const rowsToProcess = visibleRows;

  const visibleScopes = rowsToProcess.map(({ row }) => ({
    vehicleId: normalizeKey(row.vehicle.id),
    start: parseYmdDate(row.segment.startDate),
    end: parseYmdDate(row.segment.endDate)
  }));

  const isVisibleExpense = (expense: VehicleExpenseRecord) => {
    const expenseVehicleId = normalizeKey(expense.vehicleId);
    const expenseDate = parseYmdDate(expense.date);
    return visibleScopes.some((scope) => {
      if (!scope.vehicleId || scope.vehicleId !== expenseVehicleId) return false;
      if (!expenseDate || !scope.start || !scope.end) return true;
      return expenseDate.getTime() >= scope.start.getTime() && expenseDate.getTime() <= scope.end.getTime();
    });
  };

  const expenseUpserts: Array<Partial<VehicleExpenseRecord> & { id: string }> = [];
  const expenseUpsertIds = new Set<string>();
  const fineAnchors = expenseTypes.includes('FINE') ? originalExpenses.filter(expense => expense.type === 'FINE'
    && expense.status !== 'CANCELLED' && !expense.cancelledAt && isVisibleExpense(expense)) : [];
  const aggregates = fineAnchors.filter(expense => !expense.fineNotice
    && (expense.id.startsWith('vehicle-ledger__') || expense.fineSourceExpenseIds?.length));
  const resolved = aggregates.length ? await deps.resolveFineSources(aggregates.map(expense => expense.id)) : [];
  for (const aggregate of aggregates) {
    const result = resolved.find(item => item.expenseId === aggregate.id);
    if (!result || aggregate.fineSourceExpenseIds?.some(id => !result.notices.some(notice => notice.id === id))) {
      throw new Error('고지서 연결을 확인하지 못했습니다. 잠시 후 다시 저장해 주세요.');
    }
  }
  const fineSources = Array.from(new Map([...fineAnchors.filter(expense => expense.fineNotice),
    ...resolved.flatMap(item => item.notices)].map(expense => [expense.id, expense])).values());
  if (fineSources.some(source => rowsToProcess.filter(({ row }) => source.vehicleId === row.vehicle.id
    && source.date >= row.segment.startDate && source.date <= row.segment.endDate).length !== 1)) {
    throw new Error('고지서와 월별대장 기간이 일치하지 않습니다. 배정 기간을 확인해 주세요.');
  }
  rowsToProcess.forEach(({ row }) => {
    expenseTypes.forEach((type) => {
      const sourceIds = type === 'FINE' ? fineSources.filter(source => source.vehicleId === row.vehicle.id
        && source.date >= row.segment.startDate && source.date <= row.segment.endDate).map(source => source.id) : [];
      if (sourceIds.length > MAX_FINE_SOURCE_IDS) {
        throw new Error(`${row.vehicle.licensePlate} 차량의 한 배정 기간에는 과태료 고지서를 최대 ${MAX_FINE_SOURCE_IDS}건까지 연결할 수 있습니다. 저장을 중단했습니다.`);
      }
      const repairAmount = type === 'REPAIR' ? originalExpenses.filter(expense =>
        isRepairLedgerExpense(expense) && expense.vehicleId === row.vehicle.id && expense.status !== 'CANCELLED'
        && expense.date >= row.segment.startDate && expense.date <= row.segment.endDate
      ).reduce((sum, expense) => sum + expense.amount, 0) : 0;
      const amount = type === 'REPAIR'
        ? Math.round(((row.amounts[type] ?? 0) - repairAmount) * 100) / 100
        : row.amounts[type] ?? 0;
      if (amount < 0) throw new Error('수리비가 연결된 정비내역보다 작습니다. 정비내역 대장에서 금액을 수정한 뒤 다시 조회해 주세요.');
      if (amount <= 0 && !sourceIds.length) return;
      const id = buildExpenseId(yearMonth, row, type);
      expenseUpsertIds.add(id);
      expenseUpserts.push({
        id,
        vehicleId: row.vehicle.id,
        vehiclePlate: row.vehicle.licensePlate,
        date: row.segment.startDate || `${yearMonth}-01`,
        type,
        amount,
        payer: 'COMPANY',
        fineChargeTarget: type === 'FINE' ? row.fineChargeTarget : undefined,
        fineSourceExpenseIds: type === 'FINE' ? sourceIds : undefined,
        fineDriverBillingTarget: type === 'FINE' && row.fineChargeTarget === 'DRIVER'
          ? row.fineDriverBillingTarget
          : undefined,
        note: row.note || undefined,
        status: 'ACTIVE',
        operationId: resolvedOperationId,
        lastOperationId: resolvedOperationId
      });
    });
  });

  const expenseCancelIds = Array.from(new Set(
    originalExpenses
      .filter((expense) => !isRepairLedgerExpense(expense))
      .filter((expense) => expense.status !== 'CANCELLED')
      .filter(isVisibleExpense)
      .map((expense) => expense.id)
      .filter((id) => id && !expenseUpsertIds.has(id))
  ));
  attemptedAffectedDocumentIds = uniqueIds([
    ...expenseUpsertIds,
    ...expenseCancelIds
  ]);

  await deps.applyExpenseChanges({
    upserts: expenseUpserts,
    expectedFines: fineAnchors,
    cancelIds: expenseCancelIds,
    operationId: resolvedOperationId
  });

  const result = {
    operationId: resolvedOperationId,
    upsertedExpenseCount: expenseUpserts.length,
    cancelledExpenseCount: expenseCancelIds.length,
    expenseUpsertIds: Array.from(expenseUpsertIds),
    expenseCancelIds
  };

  await recordOperationSafely(deps.recordOperation, {
    domain: 'vehicle',
    yearMonth,
    operationId: resolvedOperationId,
    status: 'success',
    affectedDocumentIds: uniqueIds([
      ...result.expenseUpsertIds,
      ...result.expenseCancelIds
    ]),
    metadata: {
      upsertedExpenseCount: result.upsertedExpenseCount,
      cancelledExpenseCount: result.cancelledExpenseCount,
      billingMutation: 'automatic-after-save'
    }
  });

  return result;
  } catch (error) {
    try {
      const failedContext = {
        domain: 'vehicle' as const,
        yearMonth,
        operationId: resolvedOperationId,
        affectedDocumentIds: attemptedAffectedDocumentIds,
        errorMessage: getErrorMessage(error),
        userMessage: SUPPORT_WRITE_RETRY_USER_MESSAGE
      };
      await recordOperationSafely(deps.recordOperation, {
        ...failedContext,
        status: 'failed'
      });
      reportSupportWriteError(error, {
        ...failedContext,
        status: 'failed'
      });
    } catch { /* Even error extraction must not replace the original exception. */ }
    throw error;
  }
};

export const vehicleMonthlyLedgerMutationService = {
  saveMonthlyLedger: saveVehicleMonthlyLedgerMutation
};
