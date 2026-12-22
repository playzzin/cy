/**
 * DRAFT ONLY — not executed, not a valid failing-test record yet.
 * Run only after evidence/ui-integration/HANDOFF.ko.md boundary approval.
 * Full VehicleMonthlyLedger + SupportSaveFeedback JSX, real coordinator and
 * real monthly billing helper; virtual transport/SDK/icons/import modals.
 * buildBillingDocumentId and Timestamp are TEST DOUBLES: no real builder/SDK
 * interoperability, financial persistence, browser CSS or end-to-end claim.
 * No extracted-hook substitute and no product UI implementation in this task.
 */
import React from 'react';
import '@testing-library/jest-dom';
import { buildVehicleLedgerWorkbook, downloadSupportResourceWorkbook } from '../../utils/supportResourceExcelExport';
import { rememberSupportManagementYearMonth } from '../../utils/supportManagementState';
import { Timestamp } from 'firebase/firestore';
import { manpowerService } from '../../services/manpowerService';
import { officeStaffService } from '../../services/officeStaffService';
import { render, screen, fireEvent, waitFor, within, cleanup, act } from '@testing-library/react';
import { VehicleMonthlyLedger } from './VehicleMonthlyLedger';
import { vehicleService } from '../../services/vehicleService';
import { vehicleFineImportService } from '../../services/vehicleFineImportService';
import { vehicleBillingService, isPostedVehicleBillingStatus } from '../../services/vehicleBillingService';
import { vehicleMonthlyLedgerMutationService } from '../../services/vehicleMonthlyLedgerMutationService';
import { teamSettlementProtectionService } from '../../services/teamSettlementProtectionService';
import { saveVehicleMonthlyLedgerWithBilling } from '../../services/vehicleMonthlyLedgerSaveCoordinator';
import type { Vehicle, VehicleExpenseRecord } from '../../types/vehicle';
import type { VehicleBillingDocument } from '../../types/vehicleBilling';
import { SUPPORT_WRITE_RETRY_USER_MESSAGE } from '../../utils/supportWriteErrorReporting';

jest.mock('../../services/supportLedgerMemoService', () => ({ supportLedgerMemoService: { read: async () => null, save: async () => undefined } }));
jest.mock('../../utils/supportResourceExcelExport', () => ({ buildVehicleLedgerWorkbook: jest.fn(() => ({})), downloadSupportResourceWorkbook: jest.fn() }));

jest.mock('../../services/vehicleService', () => ({ vehicleService: {
  getExpensesByMonth: jest.fn(), listAllVehicleAssignments: jest.fn(),
  listAllVehicleBillingTargets: jest.fn(),
  getExpensesByVehicle: jest.fn(() => { throw new Error('unapproved vehicle read'); }),
  applyVehicleExpenseChanges: jest.fn(() => { throw new Error('unapproved fine correction'); })
} }));
jest.mock('../../services/vehicleBillingService', () => ({
  isPostedVehicleBillingStatus: jest.fn(),
  vehicleBillingService: {
    getBillingsByMonth: jest.fn(), replaceMonthlyLedgerDrafts: jest.fn(),
    // Explicit fake identity, NOT a copy/verification of the real ID builder.
    buildBillingDocumentId: jest.fn(({ vehicleId }: { vehicleId: string }) => `TEST-ONLY-${vehicleId}`)
  }
}));
jest.mock('../../services/vehicleMonthlyLedgerMutationService', () => ({
  vehicleMonthlyLedgerMutationService: { saveMonthlyLedger: jest.fn() }
}));
jest.mock('../../services/teamSettlementProtectionService', () => ({
  teamSettlementProtectionService: {
    getConfirmedTeamSettlementKeys: jest.fn(),
    isConfirmedTarget: jest.fn(() => false)
  }
}));
jest.mock('../../services/manpowerService', () => ({ manpowerService: {
  getWorkers: jest.fn(async () => [])
} }));
jest.mock('../../services/officeStaffService', () => ({ officeStaffService: {
  getOfficeStaff: jest.fn(async () => [])
} }));
jest.mock('../../services/teamService', () => ({}));
jest.mock('firebase/firestore', () => ({
  Timestamp: { now: jest.fn() }, FieldValue: class FieldValue {}
}));
jest.mock('@fortawesome/react-fontawesome', () => ({ FontAwesomeIcon: () => null }));
jest.mock('@fortawesome/free-solid-svg-icons', () => ({
  faBuilding: {}, faCar: {}, faChevronLeft: {}, faChevronRight: {},
  faFileInvoiceDollar: {}, faSave: {}, faExclamationTriangle: {}, faUsers: {}, faUser: {}
}));
jest.mock('lucide-react', () => ({
  Route: () => null, Sparkles: () => null, TriangleAlert: () => null,
  FileText: () => null, ChevronLeft: () => null, ChevronRight: () => null,
  ExternalLink: () => null, Maximize: () => null, ZoomIn: () => null, ZoomOut: () => null,
}));
jest.mock('../../constants/iconMap', () => ({ iconMap: {} }));
jest.mock('../../services/vehicleFineImportService', () => ({ vehicleFineImportService: { getAttachment: jest.fn(), getDetails: jest.fn(), removeAttachment: jest.fn() } }));
jest.mock('./VehicleFineImportModal', () => ({ __esModule: true, default: () => null }));
jest.mock('./VehicleTollImportModal', () => ({ __esModule: true, default: () => null }));
jest.mock('../../services/vehicleMonthlyLedgerSaveCoordinator', () => {
  const actual = jest.requireActual<typeof import('../../services/vehicleMonthlyLedgerSaveCoordinator')>(
    '../../services/vehicleMonthlyLedgerSaveCoordinator'
  );
  return { ...actual, saveVehicleMonthlyLedgerWithBilling: jest.fn(actual.saveVehicleMonthlyLedgerWithBilling) };
});

const coordinator = jest.mocked(saveVehicleMonthlyLedgerWithBilling);
const expenses = jest.mocked(vehicleService.getExpensesByMonth);
const billings = jest.mocked(vehicleBillingService.getBillingsByMonth);
const ledger = jest.mocked(vehicleMonthlyLedgerMutationService.saveMonthlyLedger);
const replacement = jest.mocked(vehicleBillingService.replaceMonthlyLedgerDrafts);
const settlements = jest.mocked(teamSettlementProtectionService.getConfirmedTeamSettlementKeys);
const confirmed = jest.mocked(teamSettlementProtectionService.isConfirmedTarget);
const vehicle = (id: string): Vehicle => ({
  id, licensePlate: `TEST-${id}`, model: 'SYNTHETIC', type: 'RENT', status: 'AVAILABLE',
  currentAssigneeId: `team-${id}`, currentAssigneeName: `TEST-TEAM-${id}`, currentAssigneeType: 'TEAM',
  contract: { type: 'RENT', startDate: '2026-01-01', endDate: '2026-12-31',
    deposit: 0, monthlyFee: 100, paymentDay: 1, financeCompany: { name: '', contact: '' } }
});
const receipt = {
  operationId: 'TEST-ONLY-ACK', upsertedExpenseCount: 0, cancelledExpenseCount: 0,
  expenseUpsertIds: [], expenseCancelIds: []
};
let acknowledged = false;
let successfulExpenseReads = 0;
let successfulBillingReads = 0;
let successfulAssignmentReads = 0;
let successfulTargetReads = 0;
let snapshotFailure = false;
let failedReplacementVehicle = '';
let stored: VehicleExpenseRecord[] = [];
let documents: VehicleBillingDocument[] = [];

// Test-only epoch instance contract. The virtual SDK remains closed; no SDK JS runs.
// Signatures follow @firebase/firestore/dist/index.d.ts Timestamp declaration.
class TestEpochTimestamp implements Timestamp {
  readonly seconds: number = 0;
  readonly nanoseconds: number = 0;

  toDate(): Date { return new Date(this.toMillis()); }
  toMillis(): number { return this.seconds * 1000 + this.nanoseconds / 1e6; }
  isEqual(other: Timestamp): boolean {
    return this.seconds === other.seconds && this.nanoseconds === other.nanoseconds;
  }
  toString(): string {
    return `Timestamp(seconds=${this.seconds}, nanoseconds=${this.nanoseconds})`;
  }
  toJSON(): ReturnType<Timestamp['toJSON']> {
    return { seconds: this.seconds, nanoseconds: this.nanoseconds, type: 'firestore/timestamp/1.0' };
  }
  valueOf(): string {
    // Official sortable representation offsets the minimum supported UTC second.
    return `${String(this.seconds + 62135596800).padStart(12, '0')}.${String(this.nanoseconds).padStart(9, '0')}`;
  }
}

function expectEpochFixtureContract() {
  // Direct fixture checks do not call SDK mocks or change service call counts.
  const epoch = new TestEpochTimestamp();
  expect([epoch.seconds, epoch.nanoseconds, epoch.toMillis()]).toEqual([0, 0, 0]);
  expect(epoch.toDate().toISOString()).toBe('1970-01-01T00:00:00.000Z');
  const date = epoch.toDate();
  date.setTime(1000);
  expect(epoch.toDate().getTime()).toBe(0);
  expect(epoch.isEqual(new TestEpochTimestamp())).toBe(true);
  const nextSecond = new (class extends TestEpochTimestamp { readonly seconds = 1; })();
  const nextNanosecond = new (class extends TestEpochTimestamp { readonly nanoseconds = 1; })();
  expect(epoch.isEqual(nextSecond)).toBe(false);
  expect(epoch.isEqual(nextNanosecond)).toBe(false);
  expect(epoch.toString()).toBe('Timestamp(seconds=0, nanoseconds=0)');
  expect(epoch.toJSON()).toEqual({ seconds: 0, nanoseconds: 0, type: 'firestore/timestamp/1.0' });
  expect(JSON.stringify(epoch)).toBe(JSON.stringify(epoch.toJSON()));
  expect(epoch.valueOf()).toBe('062135596800.000000000');
  expect(epoch.valueOf() < nextNanosecond.valueOf()).toBe(true);
  expect(nextNanosecond.valueOf() < nextSecond.valueOf()).toBe(true);
}

// This immutable fixture has the same contract for every ledger scenario.
beforeAll(expectEpochFixtureContract);

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(downloadSupportResourceWorkbook).mockResolvedValue(undefined);
  const actual = jest.requireActual<typeof import('../../services/vehicleMonthlyLedgerSaveCoordinator')>(
    '../../services/vehicleMonthlyLedgerSaveCoordinator'
  );
  coordinator.mockImplementation(actual.saveVehicleMonthlyLedgerWithBilling);
  jest.mocked(Timestamp.now).mockImplementation(() => new TestEpochTimestamp());
  jest.mocked(vehicleBillingService.buildBillingDocumentId).mockImplementation(({ vehicleId }) => `TEST-ONLY-${vehicleId}`);
  jest.mocked(isPostedVehicleBillingStatus).mockImplementation((status: Parameters<typeof isPostedVehicleBillingStatus>[0]) =>
    typeof status === 'string' && ['CONFIRMED', 'PAID', 'OVERDUE'].includes(status.trim().toUpperCase()));
  jest.mocked(manpowerService.getWorkers).mockImplementation(async () => []);
  jest.mocked(officeStaffService.getOfficeStaff).mockImplementation(async () => []);
  jest.mocked(vehicleService.getExpensesByVehicle).mockImplementation(() => { throw new Error('unapproved vehicle read'); });
  jest.mocked(vehicleService.applyVehicleExpenseChanges).mockImplementation(() => { throw new Error('unapproved fine correction'); });
  acknowledged = false;
  successfulExpenseReads = successfulBillingReads = successfulAssignmentReads = successfulTargetReads = 0;
  snapshotFailure = false;
  failedReplacementVehicle = '';
  stored = [];
  documents = [];
  window.sessionStorage.setItem('cy.support-management.year-month', '2026-09');
  expenses.mockImplementation(async () => {
    if (acknowledged && snapshotFailure) { snapshotFailure = false; throw new Error('TEST snapshot read failure'); }
    successfulExpenseReads += 1;
    return stored;
  });
  billings.mockImplementation(async () => { successfulBillingReads += 1; return documents; });
  jest.mocked(vehicleService.listAllVehicleAssignments).mockImplementation(async () => {
    successfulAssignmentReads += 1; return [];
  });
  jest.mocked(vehicleService.listAllVehicleBillingTargets).mockImplementation(async () => {
    successfulTargetReads += 1; return [];
  });
  settlements.mockImplementation(async () => ({ teamIds: new Set<string>(), teamNames: new Set<string>() }));
  confirmed.mockImplementation(() => false);
  ledger.mockImplementation(async () => { acknowledged = true; return receipt; });
  replacement.mockImplementation(async ({ desiredDocuments }) => {
    if (desiredDocuments.some(doc => doc.vehicleId === failedReplacementVehicle)) throw new Error('TEST row failure');
    return { savedIds: desiredDocuments.map(doc => doc.id), deletedDraftIds: [] };
  });
});
afterEach(() => { cleanup(); window.sessionStorage.clear(); });

async function ready(vehicles: Vehicle[] = [vehicle('A')]) {
  render(<VehicleMonthlyLedger vehicles={vehicles} teams={[]} loadingVehicles={false} />);
  expect(await screen.findByText(vehicles[0].licensePlate)).toBeTruthy();
  await waitFor(() => expect([
    successfulExpenseReads, successfulBillingReads, successfulAssignmentReads, successfulTargetReads
  ].every(count => count > 0)).toBe(true));
  await waitFor(() => expect(screen.queryByText('데이터를 불러오는 중입니다...')).toBeNull());
  expect(screen.queryByRole('columnheader', { name: /메모/ })).toBeNull();
}
function editAmount(id = 'A') {
  // eslint-disable-next-line testing-library/no-node-access -- Verify the structural layout or hidden upload input directly.
  const row = screen.getByText(`TEST-${id}`).closest('tr');
  if (!row) throw new Error('fixture row absent');
  const inputs = within(row).getAllByRole('textbox');
  fireEvent.change(inputs[0], { target: { value: '25' } });
  fireEvent.blur(inputs[0]);
  expect(screen.getByText('● 수정사항 있음')).toBeTruthy();
}

it.each([
  ['2026-09', '586,344'],
  ['2026-10', '520,100'],
  ['2026-11', '520,100'],
  ['2026-12', '505,000']
])('리스 차량 월별대장에 %s에 적용되는 계약 금액을 표시한다', async (yearMonth, expected) => {
  const lease = vehicle('LEASE');
  lease.type = 'LEASE';
  lease.contract = {
    ...lease.contract, type: 'LEASE', monthlyFee: 586344,
    leaseFeeByStartMonth: { '2026-12': 505000, '2026-10': 520100 }
  };
  window.sessionStorage.setItem('cy.support-management.year-month', yearMonth);
  await ready([lease]);
  const row = screen.getByRole('row', { name: /TEST-LEASE/ });
  expect(within(row).getAllByText(expected).length).toBeGreaterThan(0);
});

it('exports only the searched vehicle with the visible totals and does not save', async () => {
  // Flush both the initial load and the load triggered by worker hydration.
  // eslint-disable-next-line testing-library/no-unnecessary-act
  await act(async () => { render(<VehicleMonthlyLedger vehicles={[vehicle('A'), vehicle('B')]} teams={[]} loadingVehicles={false} searchText="TEST-A" />); });
  await waitFor(() => expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeEnabled());
  fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
  await waitFor(() => expect(downloadSupportResourceWorkbook).toHaveBeenCalledTimes(1));
  expect(buildVehicleLedgerWorkbook).toHaveBeenCalledWith(expect.objectContaining({ yearMonth: '2026-09', searchText: 'TEST-A' }),
    [expect.objectContaining({ vehicle: expect.objectContaining({ id: 'A' }), rentFee: 100, total: 100 })]);
  expect(ledger).not.toHaveBeenCalled();
  expect(replacement).not.toHaveBeenCalled();
});

it('exports unsaved vehicle edits without running the save coordinator', async () => {
  await ready();
  editAmount();
  fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
  await waitFor(() => expect(buildVehicleLedgerWorkbook).toHaveBeenCalledTimes(1));
  expect(buildVehicleLedgerWorkbook).toHaveBeenCalledWith(expect.objectContaining({ hasUnsavedChanges: true }),
    [expect.objectContaining({ amounts: expect.objectContaining({ FUEL: 25 }), total: 125 })]);
  expect(coordinator).not.toHaveBeenCalled();
});

it('filters by payment day without reloading or losing edits and exports only matching rows', async () => {
  const vehicles = [vehicle('A'), vehicle('B')];
  vehicles[0].contract!.paymentDay = 5;
  vehicles[1].contract!.paymentDay = 15;
  const teams: React.ComponentProps<typeof VehicleMonthlyLedger>['teams'] = [];
  let view!: ReturnType<typeof render>;
  // Flush the follow-up load triggered by worker hydration before editing.
  // eslint-disable-next-line testing-library/no-unnecessary-act
  await act(async () => { view = render(<VehicleMonthlyLedger vehicles={vehicles} teams={teams} loadingVehicles={false} />); });
  const { rerender } = view;
  await waitFor(() => expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeEnabled());
  editAmount('A');
  const readsBeforeFilter = resolvedReadCounts();

  rerender(<VehicleMonthlyLedger vehicles={vehicles} teams={teams} loadingVehicles={false} paymentDayFilter="15" />);
  expect(screen.queryByText('TEST-A')).not.toBeInTheDocument();
  expect(screen.getByText('TEST-B')).toBeInTheDocument();
  // Editing the second source row while it is the first visible row must target B.
  editAmount('B');
  fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
  await waitFor(() => expect(buildVehicleLedgerWorkbook).toHaveBeenCalledTimes(1));
  expect(buildVehicleLedgerWorkbook).toHaveBeenLastCalledWith(expect.objectContaining({ hasUnsavedChanges: true }),
    [expect.objectContaining({ vehicle: expect.objectContaining({ id: 'B' }), amounts: expect.objectContaining({ FUEL: 25 }), total: 125 })]);

  rerender(<VehicleMonthlyLedger vehicles={vehicles} teams={teams} loadingVehicles={false} paymentDayFilter="15" searchText="TEST-A" />);
  expect(screen.queryByText('TEST-A')).not.toBeInTheDocument();
  expect(screen.queryByText('TEST-B')).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeDisabled();

  rerender(<VehicleMonthlyLedger vehicles={vehicles} teams={teams} loadingVehicles={false} />);
  expect(screen.getByText('TEST-A')).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
  await waitFor(() => expect(buildVehicleLedgerWorkbook).toHaveBeenCalledTimes(2));
  expect(buildVehicleLedgerWorkbook).toHaveBeenLastCalledWith(expect.objectContaining({ hasUnsavedChanges: true }), [
    expect.objectContaining({ vehicle: expect.objectContaining({ id: 'A' }), amounts: expect.objectContaining({ FUEL: 25 }), total: 125 }),
    expect.objectContaining({ vehicle: expect.objectContaining({ id: 'B' }), amounts: expect.objectContaining({ FUEL: 25 }), total: 125 }),
  ]);
  expect(resolvedReadCounts()).toEqual(readsBeforeFilter);
  expect(coordinator).not.toHaveBeenCalled();
  expect(ledger).not.toHaveBeenCalled();
});

it('disables vehicle export after a failed month change', async () => {
  await ready();
  const error = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  expenses.mockRejectedValueOnce(Error('fixture new month failure'));
  await act(async () => rememberSupportManagementYearMonth('2026-10'));
  expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeDisabled();
  expect(downloadSupportResourceWorkbook).not.toHaveBeenCalled();
  error.mockRestore();
});
async function save() {
  fireEvent.click(screen.getByRole('button', { name: /^저장$/ }));
  await waitFor(() => expect(screen.queryByRole('button', { name: '저장 중...' })).toBeNull());
}
function resolvedReadCounts() {
  return [successfulExpenseReads, successfulBillingReads, successfulAssignmentReads, successfulTargetReads];
}
function expectResolvedRefresh(previous: number[]) {
  resolvedReadCounts().forEach((count, index) => expect(count).toBeGreaterThan(previous[index]));
  expect(screen.queryByText('데이터를 불러오는 중입니다...')).toBeNull();
  expect(screen.getByText('TEST-A')).toBeTruthy();
}
function noCompleteNotice() {
  expect(screen.queryByText('저장 및 팀 경비 반영 완료')).toBeNull();
}

it('successful reads: full real screen delegates once and preserves normal completion feedback', async () => {
  await ready();
  const previousReads = resolvedReadCounts();
  editAmount();
  await save();
  expect(coordinator).toHaveBeenCalledTimes(1); // baseline lacks wiring: intended valid failure
  expect(ledger).toHaveBeenCalledTimes(1);
  expect(billings).toHaveBeenCalledWith('2026-09', { throwOnError: true });
  expectResolvedRefresh(previousReads);
  expect(screen.getByText('저장 및 팀 경비 반영 완료')).toBeTruthy();
  expect(screen.getByText('1대의 저장된 금액을 팀별 경비에 반영했습니다.')).toBeTruthy();
  expect(screen.queryByText('● 수정사항 있음')).toBeNull();
  expect(screen.queryByText(/팀 경비 재시도/)).toBeNull();
  expect(replacement).toHaveBeenCalledTimes(1);
  expect(replacement.mock.calls[0][0].desiredDocuments[0]).toMatchObject({
    vehicleId: 'A', totalAmount: 100, status: 'DRAFT',
    lineItems: [expect.objectContaining({ sourceType: 'vehicle_ledger', amount: 100 })]
  });
});

it('partial snapshot response preserves ledger acknowledgement and forbids total completion', async () => {
  await ready(); editAmount();
  const previousReads = resolvedReadCounts();
  snapshotFailure = true;
  await save();
  expect(coordinator).toHaveBeenCalledTimes(1);
  await expect(coordinator.mock.results[0].value).resolves.toMatchObject({
    status: 'partial', ledgerStatus: 'acknowledged', billingStatus: 'snapshot-failed', ledgerResult: receipt
  });
  expect(screen.getByText('대장은 저장됐지만 팀 경비 반영에 실패했습니다.')).toBeTruthy();
  expect(screen.getByText('대장 금액은 저장되어 있습니다. 중복되지 않으니 저장을 다시 눌러 팀별 경비 반영을 재시도해 주세요.')).toBeTruthy();
  expect(screen.getByText('팀 경비 재시도 1건')).toBeTruthy();
  expect(screen.queryByText('● 수정사항 있음')).toBeNull();
  expect(replacement).not.toHaveBeenCalled();
  expectResolvedRefresh(previousReads); // actual resolved refresh, not catch
  noCompleteNotice();
});

it('successful snapshot with row failure and newly protected row retains existing count and retry display', async () => {
  await ready([vehicle('A'), vehicle('B'), vehicle('C')]);
  failedReplacementVehicle = 'B';
  confirmed.mockImplementation((_keys, target) => acknowledged && target.teamId === 'team-C');
  const previousReads = resolvedReadCounts();
  await save();
  expect(coordinator).toHaveBeenCalledTimes(1);
  await expect(coordinator.mock.results[0].value).resolves.toMatchObject({
    billingStatus: 'rows-partial', syncedCount: 1,
    failedRowIds: ['B:snapshot-B'], newlyProtectedRowIds: ['C:snapshot-C']
  });
  expect(screen.getByText('대장은 저장됐지만 팀 경비 확인이 필요합니다.')).toBeTruthy();
  expect(screen.getByText(/반영 실패 1대, 보호·수기 확인 1대/)).toBeTruthy();
  expect(screen.getByText('팀 경비 재시도 2건')).toBeTruthy();
  expectResolvedRefresh(previousReads);
  expect(replacement).toHaveBeenCalledTimes(2);
  noCompleteNotice();
});

it('dirty preflight settlement protection keeps coordinator and ledger uncalled', async () => {
  await ready(); editAmount();
  confirmed.mockImplementation(() => true);
  await save();
  expect(screen.getByText('저장을 중단했습니다.')).toBeTruthy();
  expect(screen.getByText(/해당 팀의 2026-09 정산이 이미 확정되어 변경할 수 없습니다/)).toBeTruthy();
  expect(coordinator).not.toHaveBeenCalled();
  expect(ledger).not.toHaveBeenCalled();
  expect(replacement).not.toHaveBeenCalled();
  expect(screen.getByText('● 수정사항 있음')).toBeTruthy();
  noCompleteNotice();
});

it('preflight target validation remains ahead of coordinator', async () => {
  const unassigned = vehicle('A');
  delete unassigned.currentAssigneeId; delete unassigned.currentAssigneeName; delete unassigned.currentAssigneeType;
  await ready([unassigned]); editAmount(); await save();
  expect(screen.getByText(/청구대상을 먼저 지정해 주세요/)).toBeTruthy();
  expect(coordinator).not.toHaveBeenCalled();
  expect(ledger).not.toHaveBeenCalled();
  noCompleteNotice();
});

it('strict preflight read rejection is not treated as successful empty query', async () => {
  await ready(); editAmount();
  billings.mockRejectedValueOnce(new Error('TEST strict read failure'));
  await save();
  expect(billings).toHaveBeenCalledWith('2026-09', { throwOnError: true });
  expect(screen.getByText('저장 실패')).toBeTruthy();
  expect(screen.getByText(SUPPORT_WRITE_RETRY_USER_MESSAGE)).toBeTruthy();
  expect(coordinator).not.toHaveBeenCalled();
  expect(ledger).not.toHaveBeenCalled();
  expect(replacement).not.toHaveBeenCalled();
  noCompleteNotice();
});

// Existing contract regression; no intentional product failure and no real commit claim.
it('ledger rejection preserves the original error, failure feedback and zero post-ledger work', async () => {
  await ready(); editAmount();
  const originalError = new Error('TEST ledger rejection');
  let readsAtLedger: number[] = [];
  ledger.mockImplementationOnce(async () => {
    readsAtLedger = [expenses.mock.calls.length, billings.mock.calls.length,
      settlements.mock.calls.length, jest.mocked(vehicleService.listAllVehicleAssignments).mock.calls.length,
      jest.mocked(vehicleService.listAllVehicleBillingTargets).mock.calls.length];
    throw originalError;
  });
  await save();
  expect(coordinator).toHaveBeenCalledTimes(1);
  expect(ledger).toHaveBeenCalledTimes(1);
  await expect(coordinator.mock.results[0].value).rejects.toBe(originalError);
  expect(readsAtLedger).toHaveLength(5);
  expect([expenses.mock.calls.length, billings.mock.calls.length,
    settlements.mock.calls.length, jest.mocked(vehicleService.listAllVehicleAssignments).mock.calls.length,
    jest.mocked(vehicleService.listAllVehicleBillingTargets).mock.calls.length]).toEqual(readsAtLedger);
  expect(replacement).not.toHaveBeenCalled();
  expect(vehicleService.getExpensesByVehicle).not.toHaveBeenCalled();
  expect(vehicleService.applyVehicleExpenseChanges).not.toHaveBeenCalled();
  expect(screen.getByText('저장 실패')).toBeTruthy();
  expect(screen.getByText(SUPPORT_WRITE_RETRY_USER_MESSAGE)).toBeTruthy();
  expect(screen.getByText('● 수정사항 있음')).toBeTruthy();
  noCompleteNotice();
  expect(screen.queryByText('대장은 저장됐지만 팀 경비 반영에 실패했습니다.')).toBeNull();
  expect(screen.queryByText('대장은 저장됐지만 팀 경비 확인이 필요합니다.')).toBeNull();
  expect(screen.queryByText('대장 금액은 저장되어 있습니다. 중복되지 않으니 저장을 다시 눌러 팀별 경비 반영을 재시도해 주세요.')).toBeNull();
  expect(screen.queryByText(/팀 경비 재시도/)).toBeNull();
});

it('저장된 과태료의 사진 버튼을 열고 기존 원본 안내를 보여 주며 대장은 수정하지 않는다', async () => {
  stored = [{ id: 'fine-photo', vehicleId: 'A', vehiclePlate: 'TEST-A', date: '2026-09-03', type: 'FINE', amount: 32000, payer: 'COMPANY', status: 'ACTIVE',
    fineNotice: { sourceFileName: 'notice.png', sourceSha256: 'a'.repeat(64) } as VehicleExpenseRecord['fineNotice'] }];
  jest.mocked(vehicleFineImportService.getAttachment).mockRejectedValueOnce(new Error('원본을 다시 분석해 주세요.'));
  await ready();
  expect(vehicleFineImportService.getAttachment).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'TEST-A 과태료 사진 보기' }));
  expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent('다시 분석');
  expect(vehicleFineImportService.getAttachment).toHaveBeenCalledWith('fine-photo');
  expect(ledger).not.toHaveBeenCalled();
});

it('원본 없는 수동 과태료는 금액만 남기고 사진 조회나 삭제를 요청하지 않는다', async () => {
  stored = [{ id: 'manual-fine', vehicleId: 'A', vehiclePlate: 'TEST-A', date: '2026-09-03', type: 'FINE', amount: 32000, payer: 'COMPANY' }];
  await ready();
  expect(screen.getByText('등록된 고지서 없음')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /과태료 사진 보기/ })).toBeNull();
  expect(vehicleFineImportService.getAttachment).not.toHaveBeenCalled();
  expect(vehicleFineImportService.removeAttachment).not.toHaveBeenCalled();
  expect(ledger).not.toHaveBeenCalled();
});

it('월대장 연결 원본을 하나씩 삭제해도 남은 사진과 대장 금액을 그대로 유지한다', async () => {
  const anchor: VehicleExpenseRecord = { id: 'vehicle-ledger__sep', vehicleId: 'A', vehiclePlate: 'TEST-A', date: '2026-09-01',
    type: 'FINE', amount: 64000, payer: 'COMPANY', fineSourceExpenseIds: ['first', 'second'] };
  stored = [anchor];
  const notices = ['first', 'second'].map(id => ({ ...anchor, id, attachmentExpenseId: anchor.id, amount: 32000,
    fineNotice: { sourceFileName: id + '.png', sourceSha256: 'a'.repeat(64) } as VehicleExpenseRecord['fineNotice'] }));
  jest.mocked(vehicleFineImportService.getDetails).mockResolvedValue([{ expenseId: anchor.id, notices }]);
  jest.mocked(vehicleFineImportService.getAttachment).mockResolvedValue({ base64: 'aGVsbG8=', mimeType: 'image/png', fileName: 'test.png' });
  jest.mocked(vehicleFineImportService.removeAttachment).mockResolvedValue(undefined);
  URL.createObjectURL = jest.fn(() => 'blob:test');
  URL.revokeObjectURL = jest.fn();
  await ready();
  fireEvent.click(await screen.findByText('사진 보기 · 2건'));
  const readsBeforeRemoval = expenses.mock.calls.length;
  for (const notice of notices) {
    await screen.findByRole('option', { name: new RegExp(notice.id + '.png') });
    fireEvent.click(screen.getByText('선택한 파일 삭제'));
    fireEvent.click(screen.getByText('확인, 파일 삭제'));
    await waitFor(() => expect(screen.queryByRole('option', { name: new RegExp(notice.id + '.png') })).toBeNull());
    expect(vehicleFineImportService.removeAttachment).toHaveBeenLastCalledWith(notice.id, anchor.id, 'a'.repeat(64));
  }
  expect(screen.queryByRole('dialog')).toBeNull();
  expect(screen.getByText('등록된 고지서 없음')).toBeInTheDocument();
  expect(expenses).toHaveBeenCalledTimes(readsBeforeRemoval);
  expect(stored[0].amount).toBe(64000);
  expect(ledger).not.toHaveBeenCalled();
  expect(vehicleService.applyVehicleExpenseChanges).not.toHaveBeenCalled();
});
