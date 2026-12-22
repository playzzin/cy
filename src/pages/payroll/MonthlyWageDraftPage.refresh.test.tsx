import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import MonthlyWageDraftPage from './MonthlyWageDraftPage';
import { dailyReportService } from '../../services/dailyReportService';
import { advancePaymentService } from '../../services/advancePaymentService';
import { monthlyPayrollSettlementService } from '../../services/monthlyPayrollSettlementService';
import type { MonthlyPayrollSettlement, MonthlyPayrollSettlementSaveInput } from '../../services/monthlyPayrollSettlementService';
import { manpowerService } from '../../services/manpowerService';
import * as XLSX from 'xlsx-js-style';
import { saveAs } from 'file-saver';
import { useAuth } from '../../contexts/AuthContext';
import { usePagePrimaryAccount } from '../../hooks/usePagePrimaryAccount';
import { readTransferHandoff } from '../../features/bank-transfer/transferHandoff';

// Zero-filled identifiers keep these formatting tests independent of real accounts.
const testAccountNumbers = {
    exportRow: '000000000000',
    primary: '000000000001',
    original: '000000000002',
} as const;

jest.mock('xlsx-js-style', () => ({ ...jest.requireActual('xlsx-js-style'), writeFile: jest.fn() }));
jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

jest.mock('../../contexts/AuthContext', () => ({ useAuth: jest.fn(() => ({ currentUser: null })) }));
jest.mock('../../hooks/usePagePrimaryAccount', () => ({ usePagePrimaryAccount: jest.fn(() => ({ account: null })), ensurePagePrimaryAccountReady: () => true }));
jest.mock('../../components/accounts/PagePrimaryAccountCard', () => () => null);
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [{ id: 'team', name: '검증팀' }] } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn(async () => (
    ['월급제', '일급제', '용역팀'].map((payType, index) => ({
        id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
        bankName: '국민은행', accountNumber: 'fixture-account', accountHolder: `검증${index}`,
    }))
)) } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: jest.fn() } }));
jest.mock('../../services/advancePaymentService', () => ({ advancePaymentService: { getAdvancePaymentsByYearMonth: jest.fn() } }));
jest.mock('../../services/statementOutputService', () => ({ statementOutputService: { getOutputsByMonth: async () => [] } }));
jest.mock('../../services/monthlyPayrollSettlementService', () => ({
    isFinalizedMonthlyPayrollRun: (status: string) => status === 'confirmed' || status === 'paid',
    monthlyPayrollSettlementService: {
        getSettlementsByYear: jest.fn(), saveSettlements: jest.fn().mockResolvedValue(undefined), transitionRunStatus: jest.fn(),
    },
}));
jest.mock('../../services/payrollConfigService', () => ({
    DEFAULT_ADVANCE_ITEM_LABELS: {
        corporateAdvance1: '법인가불1', corporateAdvance2: '법인가불2', corporateAdvance3: '법인가불3', corporateAdvance4: '법인가불4',
        laborAdvance1: '노무가불1', laborAdvance2: '노무가불2', laborAdvance3: '노무가불3', laborAdvance4: '노무가불4',
    },
    payrollConfigService: { getConfig: async () => ({
        deductionItems: [], incomeTaxRate: 0.03, residentTaxRate: 0.003,
        insuranceConfig: { thresholdDays: 8, dailyWorkerFeePerManDay: 1000 },
    }) },
}));
jest.mock('./components/PayslipTemplate', () => {
    const React = require('react');
    return { PayslipTemplate: React.forwardRef((_props: any, ref: any) => <div ref={ref} className="payslip-template-card">검증용 명세서</div>) };
});
let mockUseRealLedger = false;
jest.mock('./components/MonthlyAdvanceLedger', () => {
    const React = require('react');
    const RealLedger = jest.requireActual('./components/MonthlyAdvanceLedger').default;
    return { __esModule: true, default: React.forwardRef((props: any, ref: any) => mockUseRealLedger
        ? <RealLedger {...props} ref={ref} />
        : <div>{props.rows.map((row: any) => <output key={row.rowKey} data-testid={row.workerId}>
            {JSON.stringify(row.statementTaxAmounts)}
        </output>)}</div>) };
});
jest.mock('./components/SimplePayrollToolbar', () => ({ PayrollToolbar: (props: any) => (
    <div>
        <button onClick={props.fetchData}>조회</button>
        <button onClick={() => props.setPageViewMode('simple')}>간편 마감</button>
        <button onClick={() => props.setPageViewMode('standard')}>상세 급여표</button>
        <button onClick={() => props.setPageViewMode('ledger')}>가불대장</button>
        <button onClick={() => props.setLedgerSalaryModelFilter('monthly')}>월급제만</button>
        <button disabled={props.payrollSettlementDisabled || props.payrollSettlementSaving || props.payrollSettlementLoading} onClick={props.handleSavePayrollSettlement}>초안 저장</button>
        <button disabled={props.actionsDisabled} onClick={props.openPayslipPreview}>명세서</button>
        <button disabled={props.actionsDisabled} onClick={() => props.setShowKBPreview(true)}>은행 이체</button>
        <button aria-pressed={props.businessIncomeApplied} onClick={() => props.applyCalculatedDeductions({
            applyInsurance: props.insuranceApplied, applyInsuranceTeamSiteOnly: props.insuranceTeamSiteOnly,
            applyBusinessIncome: !props.businessIncomeApplied, applyUtilities: true, applyDailyFee: props.dailyFeeApplied,
        })}>사업소득</button>
        <button onClick={() => { props.setFilterMode('worker'); props.setSelectedWorkerId('worker-1'); }}>작업자 변경</button>
    </div>
) }));

const month = new Date().toISOString().slice(0, 7);
const reports = (unitPrice = 110500) => [{
    id: 'report', date: `${month}-01`, teamId: 'team', teamName: '검증팀', paymentType: '계산서',
    workers: ['월급제', '일급제', '용역팀'].map((payType, index) => ({
        workerId: `worker-${index}`, name: `검증${index}`, teamId: 'team', payType, manDay: 10, unitPrice,
    })),
}];
const savedOptions = {
    insuranceApplied: false, insuranceTeamSiteOnly: false, businessIncomeApplied: true,
    utilitiesApplied: true, dailyFeeApplied: false,
};
const expectTaxes = async (income: number, resident: number, workerIds = ['worker-0', 'worker-1', 'worker-2']) => {
    await waitFor(() => {
        workerIds.forEach(id => expect(JSON.parse(screen.getByTestId(id).textContent || '{}')).toMatchObject({
            businessIncomeTax: income, businessResidentTax: resident,
        }));
    });
};
const ready = async () => {
    await screen.findByTestId('worker-0');
    await waitFor(() => expect(screen.queryByText('급여 계산을 적용하고 있습니다...')).not.toBeInTheDocument());
};

it('페이지 안에서 이체 설정을 파일에 반영하고 원래 급여 화면 상태로 돌아온다', async () => {
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(
        ['월급제', '일급제', '용역팀'].map((payType, index) => ({
            id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
            bankName: '국민은행', accountNumber: testAccountNumbers.exportRow, accountHolder: `검증${index}`,
        }))
    );
    render(<MonthlyWageDraftPage />);
    await ready();
    const ledgerRow = screen.getByTestId('worker-0');
    const openButton = screen.getByRole('button', { name: '은행 이체' });
    await waitFor(() => expect(openButton).toBeEnabled());
    openButton.focus();
    fireEvent.click(openButton);

    const preview = screen.getByRole('region', { name: '국민은행용 엑셀 미리보기' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(ledgerRow).not.toBeVisible();
    expect(within(preview).getByRole('heading')).toHaveFocus();
    fireEvent.change(within(preview).getByLabelText('받는분통장표시'), { target: { value: '검증급여' } });
    fireEvent.change(within(preview).getByLabelText('내통장메모 규칙'), { target: { value: '{이름} 정산' } });
    fireEvent.change(within(preview).getByLabelText('이체금액 적용 기준'), { target: { value: 'invoiceAdvance' } });
    expect(within(preview).getByText('다운로드할 이체금액 데이터가 없습니다.')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: '국민은행용 다운로드' })).toBeDisabled();
    fireEvent.change(within(preview).getByLabelText('이체금액 적용 기준'), { target: { value: 'totalAmount' } });
    await waitFor(() => expect(within(preview).getByRole('button', { name: '국민은행용 다운로드' })).toBeEnabled());
    fireEvent.click(within(preview).getByRole('button', { name: '국민은행용 다운로드' }));
    const workbook = (XLSX.writeFile as jest.Mock).mock.calls[0][0];
    expect(workbook.Sheets['국민은행용'].C2.v).toBe(1105000);
    expect(workbook.Sheets['국민은행용'].D2.v).toBe('검증급여');
    expect(workbook.Sheets['국민은행용'].E2.v).toBe('검증0 정산');

    fireEvent.click(within(preview).getByRole('button', { name: '← 급여 화면으로' }));
    expect(screen.queryByRole('region', { name: '국민은행용 엑셀 미리보기' })).not.toBeInTheDocument();
    expect(screen.getByTestId('worker-0')).toBe(ledgerRow);
    expect(ledgerRow).toBeVisible();
    await waitFor(() => expect(openButton).toHaveFocus());
});

beforeEach(() => {
    jest.clearAllMocks();
    mockUseRealLedger = false;
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockResolvedValue([]);
    (monthlyPayrollSettlementService.saveSettlements as jest.Mock).mockReset().mockResolvedValue(undefined);
    (useAuth as jest.Mock).mockReturnValue({ currentUser: null });
    (usePagePrimaryAccount as jest.Mock).mockReturnValue({ account: null });
    sessionStorage.clear();
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(
        ['월급제', '일급제', '용역팀'].map((payType, index) => ({
            id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
            bankName: '국민은행', accountNumber: 'fixture-account', accountHolder: `검증${index}`,
        }))
    );
    (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue(reports());
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([]);
});

it('전체 노무를 저장한 뒤 새 화면에서 수정된 가불과 분류를 복원하고 메모만 재저장한다', async () => {
    mockUseRealLedger = true;
    let amount = 500000;
    let stored: MonthlyPayrollSettlement[] = [];
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockImplementation(async () => [{
        id: 'advance', yearMonth: month, workerId: 'worker-0', teamId: 'team', salaryModel: '월급제',
        items: { laborAdvance3: amount }, updatedAt: new Date(), assignmentType: 'corporate',
    }]);
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockImplementation(async () => stored);
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    save.mockImplementation(async (drafts: MonthlyPayrollSettlementSaveInput[]) => {
        stored = drafts.map(draft => ({ ...draft, runStatus: 'draft', updatedAt: { _methodName: 'serverTimestamp' } }));
    });
    const saveButton = () => screen.getByRole('button', { name: '초안 저장' });
    const allocation = () => screen.getByRole('button', { name: '검증0 공제 분류' });
    const { unmount } = render(<MonthlyWageDraftPage />);
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(await screen.findByRole('button', { name: '전체 노무' }));
    await waitFor(() => expect(allocation()).toHaveTextContent('노무'));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(stored[0]?.rows.map(row => row.manualInput.allocationMode)).toEqual(['labor', 'labor', 'labor']));
    expect(save.mock.calls[0][2].size).toBe(3);
    unmount();

    amount = 300000;
    render(<MonthlyWageDraftPage />);
    await waitFor(() => expect(allocation()).toHaveTextContent('노무'));
    expect(await screen.findByDisplayValue('300,000')).toBeInTheDocument();
    fireEvent.change(screen.getAllByPlaceholderText('메모')[0], { target: { value: '급여 확인' } });
    amount = 0;
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() => expect(screen.queryByDisplayValue('300,000')).not.toBeInTheDocument());
    await waitFor(() => expect(saveButton()).toBeEnabled());
    expect(screen.getByDisplayValue('급여 확인')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '간편 마감' }));
    fireEvent.click(screen.getAllByRole('button', { name: '초안 저장' })[0]);
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    const worker = stored[0].rows.find(row => row.workerId === 'worker-0');
    expect(worker?.manualInput).toMatchObject({ allocationMode: 'labor', labor: { currentAdvance: 0 } });
    expect(stored[0].rows.some(row => row.manualInput.personalMemo === '급여 확인')).toBe(true);
    expect(stored[0].rows.every(row => row.invoiceGrossAmount === 0 && row.laborGrossAmount === row.grossAmount)).toBe(true);
    expect(save.mock.calls[1][2].size).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: '가불대장' }));
    fireEvent.click(screen.getByRole('button', { name: '월급제만' }));
    fireEvent.click(screen.getByRole('button', { name: '전체 분리' }));
    await waitFor(() => expect(allocation()).toHaveTextContent('분리'));
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    await waitFor(() => expect(save).toHaveBeenCalledTimes(3));
    expect(stored[0].rows.filter(row => row.manualInput.allocationMode === 'split').map(row => row.workerId)).toEqual(['worker-0']);
    expect(save.mock.calls[2][2].get(worker?.rowKey)).toEqual({ from: 'labor', to: 'split' });
    expect(save.mock.calls[2][2].size).toBe(1);
});

it('확인센터와 하단 경고가 현재 조회 결과의 지급계좌 확인 건수를 함께 갱신한다', async () => {
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(
        ['월급제', '일급제', '용역팀'].map((payType, index) => ({
            id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
            bankName: '국민은행', accountNumber: index === 0 ? ' ' : 'fixture-account', accountHolder: `검증${index}`,
        }))
    );
    render(<MonthlyWageDraftPage />);
    await ready();
    expect(screen.getAllByText(/지급계좌 확인 필요 1건/)).toHaveLength(2);
    expect(screen.queryByText(/건의 계좌 정보가 누락/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '작업자 변경' }));
    expect(await screen.findByText(/지급계좌 확인 필요 0건/)).toBeInTheDocument();
    expect(screen.queryByText(/지급계좌 확인 필요 1건/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '은행 이체' })).toBeEnabled());
    expect(screen.getByText(/지급계좌 확인 필요 0건/)).toBeInTheDocument();
});

it('로그인하지 않은 상태에서는 미리보기 송금 목록 전달을 막는다', async () => {
    render(<MonthlyWageDraftPage />);
    await ready();
    await waitFor(() => expect(screen.getByRole('button', { name: '은행 이체' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '은행 이체' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '송금 목록에 담기' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '송금 목록에 담기' }));
    expect(screen.getByRole('alert')).toHaveTextContent('로그인 후 송금 목록에 담아 주세요.');
    expect(sessionStorage.length).toBe(0);
});

it('현재 세후 미리보기의 대표계좌와 원계좌·표시문구를 같은 로그인 계정 송금 목록으로 전달한다', async () => {
    (useAuth as jest.Mock).mockReturnValue({ currentUser: { uid: 'fixture-user' } });
    (usePagePrimaryAccount as jest.Mock).mockReturnValue({
        account: { bankName: '신한은행', accountNumber: testAccountNumbers.primary, accountHolder: '검증대표계좌' },
    });
    const originalLocation = window.location;
    const assign = jest.fn();
    Object.defineProperty(window, 'location', { configurable: true, value: { ...originalLocation, assign } });
    try {
        render(<MonthlyWageDraftPage />);
        await ready();
        fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
        await expectTaxes(33150, 3315);
        await waitFor(() => expect(screen.getByRole('button', { name: '은행 이체' })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: '은행 이체' }));
        const preview = screen.getByRole('region', { name: '국민은행용 엑셀 미리보기' });
        fireEvent.change(within(preview).getByLabelText('받는분통장표시'), { target: { value: '검증급여' } });
        fireEvent.change(within(preview).getByLabelText('내통장메모 규칙'), { target: { value: '{이름} 정산' } });
        fireEvent.click(within(preview).getByRole('checkbox', { name: /검증0/ }));
        fireEvent.click(within(preview).getByRole('button', { name: '선택 → 대표계좌' }));
        await waitFor(() => expect(within(preview).getByRole('button', { name: '송금 목록에 담기' })).toBeEnabled());
        fireEvent.click(within(preview).getByRole('button', { name: '송금 목록에 담기' }));
        const rows = readTransferHandoff('fixture-user');
        expect(rows).toHaveLength(3);
        expect(rows?.find(row => row.name === '검증0')).toMatchObject({
            amount: 1068535, bankCode: '088', accountNumber: testAccountNumbers.primary, accountHolder: '검증대표계좌',
            receiverDisplay: '검증급여', senderMemo: '검증0 정산',
        });
        expect(rows?.find(row => row.name === '검증1')).toMatchObject({
            amount: 1068535, bankCode: '004', accountNumber: 'fixture-account', accountHolder: '검증1',
        });
        expect(assign).toHaveBeenCalledWith('/payroll/bank-transfer?import=payroll');
        expect(monthlyPayrollSettlementService.saveSettlements).not.toHaveBeenCalled();
    } finally {
        Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
    }
});

it('오류 계좌는 다운로드에서 제외하고 전체 선택의 대표계좌 적용·원계좌 복원을 출력에 반영한다', async () => {
    (usePagePrimaryAccount as jest.Mock).mockReturnValue({
        account: { bankName: '신한은행', accountNumber: testAccountNumbers.primary, accountHolder: '검증대표계좌' },
    });
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(
        ['월급제', '일급제', '용역팀'].map((payType, index) => ({
            id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
            bankName: '국민은행', accountNumber: index === 1 ? '' : testAccountNumbers.original, accountHolder: `검증${index}`,
        }))
    );
    render(<MonthlyWageDraftPage />);
    await ready();
    await waitFor(() => expect(screen.getByRole('button', { name: '은행 이체' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '은행 이체' }));
    const preview = screen.getByRole('region', { name: '국민은행용 엑셀 미리보기' });
    const download = within(preview).getByRole('button', { name: '국민은행용 다운로드' });
    expect(within(preview).getByText(/검증 오류로 다운로드 제외 1건/)).toBeInTheDocument();
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    const original = (XLSX.writeFile as jest.Mock).mock.calls[0][0].Sheets['국민은행용'];
    expect(original['!ref']).toBe('A1:E3');
    expect(original.B2.v).toBe(testAccountNumbers.original);

    fireEvent.click(within(preview).getByRole('checkbox', { name: '작업자 선택' }));
    fireEvent.click(within(preview).getByRole('button', { name: '선택 → 대표계좌' }));
    expect(within(preview).queryByText(/검증 오류로 다운로드 제외/)).not.toBeInTheDocument();
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    const applied = (XLSX.writeFile as jest.Mock).mock.calls[1][0].Sheets['국민은행용'];
    expect(applied['!ref']).toBe('A1:E4');
    for (const index of [2, 3, 4]) {
        expect(applied[`A${index}`].v).toBe('088');
        expect(applied[`B${index}`].v).toBe(testAccountNumbers.primary);
        expect(applied[`C${index}`].v).toBe(1105000);
    }

    fireEvent.click(within(preview).getByRole('button', { name: '원계좌 복원' }));
    await waitFor(() => expect(download).toBeEnabled());
    fireEvent.click(download);
    expect((XLSX.writeFile as jest.Mock).mock.calls[2][0].Sheets['국민은행용']).toEqual(original);
    expect(monthlyPayrollSettlementService.saveSettlements).not.toHaveBeenCalled();
});

it('재조회와 작업자 변경 후에도 선택한 세금을 모든 급여 유형에 다시 계산한다', async () => {
    render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    await expectTaxes(33150, 3315);

    (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue(reports(170000));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await expectTaxes(51000, 5100);
    fireEvent.click(screen.getByRole('button', { name: '작업자 변경' }));
    await expectTaxes(51000, 5100, ['worker-1']);
    await waitFor(() => expect(screen.queryByTestId('worker-0')).not.toBeInTheDocument());
});

it('저장된 세금 설정을 복원한 뒤 같은 조건으로 여러 번 조회해도 세금이 유지된다', async () => {
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([{
        id: 'saved', yearMonth: month, teamId: 'team', rows: [], calculationOptions: savedOptions,
    }]);
    render(<MonthlyWageDraftPage />);
    await expectTaxes(33150, 3315);
    for (const price of [170000, 110500]) {
        (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue(reports(price));
        fireEvent.click(screen.getByRole('button', { name: '조회' }));
        await expectTaxes(price * 10 * 0.03, price * 10 * 0.003);
    }
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    await expectTaxes(0, 0);
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await ready();
    expect(screen.getByRole('button', { name: '사업소득' })).toHaveAttribute('aria-pressed', 'false');
    await expectTaxes(0, 0);
});

it('세금 선택 직후 조회가 먼저 완료되어도 마지막 선택을 적용한다', async () => {
    render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await expectTaxes(33150, 3315);
});

it('정산 설정이 급여 원본보다 늦게 도착해도 복원 후 재조회에 적용한다', async () => {
    let resolveSaved!: (value: unknown[]) => void;
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { resolveSaved = resolve; }));
    render(<MonthlyWageDraftPage />);
    await screen.findByTestId('worker-0');
    await act(async () => resolveSaved([{ id: 'saved', yearMonth: month, teamId: 'team', rows: [], calculationOptions: savedOptions }]));
    await expectTaxes(33150, 3315);
    (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue(reports(170000));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await expectTaxes(51000, 5100);
});

it('조회 결과가 비어 있으면 이전 급여를 다시 계산해 되살리지 않는다', async () => {
    render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    await expectTaxes(33150, 3315);
    (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() => expect(screen.queryByTestId('worker-0')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.queryByText('급여 계산을 적용하고 있습니다...')).not.toBeInTheDocument());
    expect(screen.getByText(/현재 조회된 급여 0건/)).toBeInTheDocument();
});

jest.mock('./components/SimplePayrollClosingTable', () => ({ SimplePayrollClosingTable: ({ rows, onMarkReviewed, statusActionLoading }: any) => <div>
    <button disabled={statusActionLoading} onClick={onMarkReviewed}>검토 완료</button>
    {rows.map((row: any) => <output key={row.id} data-testid={'closing-' + row.id}>{JSON.stringify(row)}</output>)}
</div> }));

it.each([0, -15000, 45000])('가불대장에서 원본 가불을 %i원으로 수정하면 마감·저장·분할 금액에 한 번만 반영한다', async amount => {
    mockUseRealLedger = true;
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockResolvedValue([{
        id: 'advance', yearMonth: month, workerId: 'worker-0', teamId: 'team', salaryModel: '월급제',
        items: { corporateAdvance3: 60000, corporateAdvance4: 5000 }, assignmentType: 'corporate',
    }]);
    render(<MonthlyWageDraftPage />);
    const field = await screen.findByDisplayValue('60,000');
    fireEvent.change(field, { target: { value: String(amount) } });
    fireEvent.blur(field);
    fireEvent.click(screen.getByRole('button', { name: '간편 마감' }));
    const id = `${month}__worker-0__team__월급제`;
    const netAmount = 1105000 - amount - 5000;
    const amounts = { totalDeduction: amount + 5000, netAmount };
    await waitFor(() => expect(screen.getByRole('button', { name: '초안 저장' })).toBeEnabled());
    expect(JSON.parse(screen.getByTestId('closing-' + id).textContent || '{}')).toMatchObject(amounts);
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
    expect(draft.rows.find(row => row.workerId === 'worker-0')).toMatchObject({
        ...amounts, invoiceNetAmount: netAmount, laborNetAmount: 0,
        paymentSnapshot: { totalAmount: netAmount, invoiceNetAmount: netAmount, laborNetAmount: 0 },
    });
});

it('보증금 환급과 기타 공제가 상쇄되어도 마감 저장본에 두 세부 내역을 유지한다', async () => {
    mockUseRealLedger = true;
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockResolvedValue([{
        id: 'correction', yearMonth: month, workerId: 'worker-0', teamId: 'team', salaryModel: '월급제',
        deposit: -10000, items: { other: 10000 }, assignmentType: 'corporate',
    }]);
    render(<MonthlyWageDraftPage />);
    await screen.findByRole('button', { name: '검증0 공제 분류' });
    await waitFor(() => expect(screen.getByRole('button', { name: '초안 저장' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
    const row = draft.rows.find(candidate => candidate.workerId === 'worker-0');
    expect(row).toMatchObject({ totalDeduction: 0, netAmount: 1105000 });
    expect(row?.paymentSnapshot?.deductionBreakdown).toMatchObject({
        total: 0, hasData: true,
        standardLines: [{ label: '보증금', amount: -10000 }],
        additionalLines: [{ label: '기타', amount: 10000 }],
    });
});

it('사업소득세 적용 후 저장된 법인·노무 실수령액과 확정용 스냅샷이 일치한다', async () => {
    mockUseRealLedger = true;
    render(<MonthlyWageDraftPage />);
    await screen.findByRole('button', { name: '검증0 공제 분류' });
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '초안 저장' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
    const split = { invoiceNetAmount: 1068535, laborNetAmount: 0 };
    expect(draft.rows[0]).toMatchObject({
        netAmount: 1068535, ...split, paymentSnapshot: { totalAmount: 1068535, ...split },
    });
});

it.each(['other', 'laborAdvance3', 'deposit'])('음수 정정은 간편 마감과 저장본, 확정 후에도 공제 상세의 부호와 실지급액을 유지한다 (%s)', async item => {
    mockUseRealLedger = true;
    (advancePaymentService.getAdvancePaymentsByYearMonth as jest.Mock).mockResolvedValue([{
        id: 'correction', yearMonth: month, workerId: 'worker-0', teamId: 'team', salaryModel: '월급제',
        ...(item === 'deposit' ? { deposit: -10000 } : { items: { [item]: -10000 } }), assignmentType: 'labor',
    }]);
    const { unmount } = render(<MonthlyWageDraftPage />);
    await screen.findByRole('button', { name: '검증0 공제 분류' });
    const saveButton = () => screen.getAllByRole('button', { name: '초안 저장' })[0];
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
    const row = draft.rows.find(candidate => candidate.workerId === 'worker-0')!;
    const amounts = { personalDeduction: -10000, totalDeduction: -10000, netAmount: 1115000 };
    expect(row.paymentSnapshot?.deductionBreakdown).toMatchObject({ total: -10000 });
    expect(row).toMatchObject(amounts);
    expect(row.paymentSnapshot).toMatchObject({ totalDeduction: -10000, totalAmount: 1115000 });
    const checkClosing = () => {
        fireEvent.click(screen.getByRole('button', { name: '간편 마감' }));
        expect(JSON.parse(screen.getByTestId('closing-' + row.paymentSnapshot?.id).textContent || '{}')).toMatchObject(amounts);
        fireEvent.click(screen.getByRole('button', { name: '상세 급여표' }));
        fireEvent.click(screen.getByRole('button', { name: '검증0 급여 상세' }));
        expect(screen.getByLabelText('총 차감액')).toHaveTextContent('+10,000');
        expect(screen.queryByText('--10,000')).not.toBeInTheDocument();
    };
    checkClosing();
    unmount();
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([{ ...draft, id: 'saved', runStatus: 'confirmed' }]);
    render(<MonthlyWageDraftPage />);
    await screen.findByRole('button', { name: '검증0 공제 분류' });
    checkClosing();
});

describe('검토 시 조회했던 버전과 작업자 목록을 확인한다', () => {
    const verifyRecipients = async (mode: string) => {
        jest.spyOn(window, 'confirm').mockReturnValue(true);
        const alert = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
        if (mode === '상태 변경 후 조회 실패') jest.spyOn(console, 'error').mockImplementation(() => undefined);
        const { unmount } = render(<MonthlyWageDraftPage />);
        await ready();
        fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
        const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
        await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
        unmount();
        const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
        const rows = [...draft.rows];
        if (mode === '누락') rows.pop();
        if (mode === '숨은 행') rows.push({ ...rows[0], workerId: 'hidden', rowKey: 'hidden', paymentSnapshot: { id: 'hidden' } });
        if (mode === '같은 금액의 다른 작업자') rows[0] = { ...rows[0], workerId: 'other-worker' };
        if (mode === '같은 총액의 다른 분리 금액') rows[0] = { ...rows[0], invoiceNetAmount: 1005000, laborNetAmount: 100000 };
        if (mode === '저장 행과 계산본 실지급액 불일치') rows[0] = {
            ...rows[0], paymentSnapshot: { ...rows[0].paymentSnapshot, totalAmount: 12345 },
        };
        const saved = { ...draft, id: 'saved', runStatus: 'draft', draftRevision: 5, rows };
        (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([saved]);
        render(<MonthlyWageDraftPage />);
        await ready();
        fireEvent.click(screen.getByRole('button', { name: '간편 마감' }));
        if (mode === '상태 변경 후 조회 실패') {
            (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockRejectedValueOnce(new Error('read failed'));
        }
        fireEvent.click(screen.getByRole('button', { name: '검토 완료' }));
        return { transition: monthlyPayrollSettlementService.transitionRunStatus, alert };
    };

    afterEach(() => jest.restoreAllMocks());

    it('재조회만 실패하면 검토 완료 사실을 알리고 초안 재저장을 차단한다', async () => {
        const { transition } = await verifyRecipients('상태 변경 후 조회 실패');
        expect(await screen.findByRole('alert')).toHaveTextContent('검토 완료 처리됐습니다');
        expect(screen.getByRole('button', { name: '초안 저장' })).toBeDisabled();
        expect(transition).toHaveBeenCalledTimes(1);
    });

    it('조회한 버전과 상태로 검토 완료를 요청한다', async () => {
        const { transition } = await verifyRecipients('정상');
        await waitFor(() => expect(transition).toHaveBeenCalledWith([
            expect.objectContaining({ id: 'saved', draftRevision: 5, runStatus: 'draft' }),
        ], 'reviewed', expect.anything()));
    });

    it.each(['누락', '숨은 행', '같은 금액의 다른 작업자'])('지급 대상 불일치를 차단한다 (%s)', async mode => {
        const { alert, transition } = await verifyRecipients(mode);
        expect(transition).not.toHaveBeenCalled();
        expect(alert).toHaveBeenCalledWith(expect.stringMatching(/지급 대상/));
    });
    it.each(['같은 총액의 다른 분리 금액', '저장 행과 계산본 실지급액 불일치'])('저장된 금액과 다르면 검토를 중단한다 (%s)', async mode => {
        const { alert, transition } = await verifyRecipients(mode);
        expect(transition).not.toHaveBeenCalled();
        expect(alert).toHaveBeenCalledWith(expect.stringMatching(/금액/));
    });
});
it.each(['지급 완료', '계산본 금액 불일치'])('과거 급여는 상세 조회만 허용하고 이체 대상에서 제외한다 (%s)', async mode => {
    const { unmount } = render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    const save = monthlyPayrollSettlementService.saveSettlements as jest.Mock;
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    unmount();
    const draft: MonthlyPayrollSettlementSaveInput = save.mock.calls[0][0][0];
    if (mode === '계산본 금액 불일치') {
        draft.rows[0].paymentSnapshot = { ...draft.rows[0].paymentSnapshot, totalAmount: 999999 };
    }
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([{
        ...draft, id: 'historical', runStatus: mode === '지급 완료' ? 'paid' : 'confirmed', rows: [draft.rows[0]],
    }]);
    render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '은행 이체' }));
    const preview = screen.getByRole('region', { name: '국민은행용 엑셀 미리보기' });
    expect(within(preview).getByText('다운로드할 이체금액 데이터가 없습니다.')).toBeInTheDocument();
    expect(within(preview).getByRole('button', { name: '국민은행용 다운로드' })).toBeDisabled();
    const paid = mode === '지급 완료';
    expect(within(preview).getByText(paid ? /지급완료된 급여/ : /저장된 실지급액 불일치/)).toBeInTheDocument();
    expect(within(preview).getByText(paid ? '이체 금액 대조 · 일치' : '이체 금액 대조 · 확인 필요')).toBeInTheDocument();
    expect(within(preview).getByText(paid
        ? '선택 기준 합계 0원 · 다운로드 0원 · 차이 0원'
        : /계좌 검증 결과와 다운로드 제외 사유/)).toBeInTheDocument();
});

it.each([true, false])('확정된 세금은 가불대장에서도 저장 당시 금액을 유지한다 (현재 원본 존재: %s)', async hasCurrentSource => {
    const id = `${month}__worker-0__team__월급제`;
    const empty = { standardLines: [], additionalLines: [], total: 0, hasData: false };
    const paymentSnapshot = {
        id, workerId: 'worker-0', workerName: '검증0', teamId: 'team', teamName: '검증팀', month,
        companyId: '', companyName: '', idNumber: '', unitPrice: 110500, totalManDay: 10,
        grossAmount: 1105000, invoiceGrossAmount: 1105000, laborGrossAmount: 0,
        invoiceManDay: 10, laborManDay: 0, invoiceNetAmount: 1068535, laborNetAmount: 0,
        totalDeduction: 36465, totalAmount: 1068535, workEntries: [],
        deductionBreakdown: empty,
        taxBreakdown: { ...empty, hasData: true, total: 36465, additionalLines: [
            { label: '[3.0%] 사업소득세', amount: 33150 }, { label: '[0.3%] 소득세', amount: 3315 },
        ] },
        taxRateSnapshot: {}, isValid: true, errors: {}, bankName: '국민은행', bankCode: '004',
        accountNumber: 'fixture-account', accountHolder: '검증0', displayContent: '월급',
    };
    (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue(hasCurrentSource ? reports(170000) : []);
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockResolvedValue([{
        id: 'saved', yearMonth: month, teamId: 'team', runStatus: 'confirmed', calculationOptions: savedOptions,
        rows: [{ rowKey: id, workerId: 'worker-0', yearMonth: month, teamId: 'team', paymentSnapshot,
            grossAmount: 1105000, netAmount: 1068535, taxDeduction: 36465, totalDeduction: 36465, personalDeduction: 0 }],
    }]);
    render(<MonthlyWageDraftPage />);
    await ready();
    fireEvent.click(screen.getByRole('button', { name: '간편 마감' }));
    expect(JSON.parse(screen.getByTestId(`closing-${id}`).textContent || '{}').netAmount).toBe(1068535);
    expect(screen.getAllByTestId(/^closing-/)).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '가불대장' }));
    expect(screen.queryByTestId('worker-1')).not.toBeInTheDocument();
    await expectTaxes(33150, 3315, ['worker-0']);
});

it('저장 설정이 늦게 도착해도 사용자의 최신 세금 선택을 유지해야 한다', async () => {
    let resolveSaved!: (value: unknown[]) => void;
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { resolveSaved = resolve; }));
    render(<MonthlyWageDraftPage />);
    await screen.findByTestId('worker-0');
    fireEvent.click(screen.getByRole('button', { name: '사업소득' }));
    await expectTaxes(33150, 3315);
    await act(async () => resolveSaved([{
        id: 'saved', yearMonth: month, teamId: 'team', rows: [], runStatus: 'draft',
        calculationOptions: { ...savedOptions, businessIncomeApplied: false },
    }]));
    await waitFor(() => expect(screen.queryByText('급여 계산을 적용하고 있습니다...')).not.toBeInTheDocument());
    expect(screen.getByRole('button', { name: '사업소득' })).toHaveAttribute('aria-pressed', 'true');
    await expectTaxes(33150, 3315);
});

it('재조회가 진행 중일 때 이전 금액을 저장하면 안 된다', async () => {
    render(<MonthlyWageDraftPage />);
    await ready();
    let resolveReports!: (value: unknown[]) => void;
    (dailyReportService.getReportsByRange as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { resolveReports = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() => expect(dailyReportService.getReportsByRange).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: '초안 저장' }));
    // The save boundary is mocked: this test never writes payroll data.
    const calls = (monthlyPayrollSettlementService.saveSettlements as jest.Mock).mock.calls;
    await act(async () => resolveReports(reports(170000)));
    expect(calls).toHaveLength(0);
});

it('정산 조회 실패 중 저장과 출력을 막고 재조회로 복구한다', async () => {
    const warning = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockRejectedValueOnce(new Error('fixture failure'));
    render(<MonthlyWageDraftPage />);
    await screen.findByRole('alert');
    expect(screen.getByRole('button', { name: '초안 저장' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '명세서' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '다시 조회' }));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole('button', { name: '명세서' })).toBeEnabled());
    warning.mockRestore();
});

it('저장 후 다시 읽기만 실패하면 저장 완료를 알리고 중복 저장을 막는다', async () => {
    const warning = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    try {
        render(<MonthlyWageDraftPage />);
        await ready();
        const button = screen.getByRole('button', { name: '초안 저장' });
        await waitFor(() => expect(button).toBeEnabled());
        (monthlyPayrollSettlementService.getSettlementsByYear as jest.Mock).mockRejectedValueOnce(new Error('read failed'));
        fireEvent.click(button);
        expect(await screen.findByRole('alert')).toHaveTextContent('초안은 저장됐습니다');
        expect(button).toBeDisabled();
        expect(monthlyPayrollSettlementService.saveSettlements).toHaveBeenCalledTimes(1);
    } finally {
        alert.mockRestore();
        warning.mockRestore();
    }
});

it('계좌와 세율이 없는 명세서도 확인창 없이 개별·일괄 Excel과 PDF를 출력한다', async () => {
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(
        ['월급제', '일급제', '용역팀'].map((payType, index) => ({
            id: `worker-${index}`, name: `검증${index}`, teamId: 'team', teamName: '검증팀', payType,
            bankName: '', accountNumber: '', accountHolder: '',
        }))
    );
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    const print = jest.spyOn(window, 'print').mockImplementation(() => undefined);
    try {
        render(<MonthlyWageDraftPage />);
        await ready();
        await waitFor(() => expect(screen.getByRole('button', { name: '명세서' })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: '명세서' }));
        await waitFor(() => expect(screen.getByRole('button', { name: '명세서' })).toBeEnabled());
        expect(screen.getByText('확인 · 계좌번호가 없습니다.')).toBeInTheDocument();
        expect(screen.getByText('확인 · 세율 정보가 없습니다.')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: '개별 EXCEL' }));
        expect(XLSX.writeFile).toHaveBeenCalledTimes(1);
        fireEvent.click(screen.getByRole('button', { name: /일괄 EXCEL/ }));
        await waitFor(() => expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), expect.stringMatching(/\.zip$/)));

        fireEvent.click(screen.getByRole('button', { name: '개별 PDF' }));
        await waitFor(() => expect(print).toHaveBeenCalledTimes(1));
        await waitFor(() => expect(screen.getByRole('button', { name: /일괄 PDF/ })).toBeEnabled());
        fireEvent.click(screen.getByRole('button', { name: /일괄 PDF/ }));
        await waitFor(() => expect(print).toHaveBeenCalledTimes(2));
        expect(confirm).not.toHaveBeenCalled();

        // 발행 기록에는 기존 경고 확인을 유지한다. 취소하므로 저장하지 않는다.
        fireEvent.click(screen.getByRole('button', { name: '발행 확정' }));
        expect(confirm).toHaveBeenCalledTimes(1);
    } finally {
        confirm.mockRestore();
        print.mockRestore();
    }
});
