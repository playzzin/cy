import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import ExcelJS from 'exceljs';
import { saveAs } from 'file-saver';
import LaborCostStatementGeneratorPage from './LaborCostStatementGeneratorPage';
import SupportLaborStatementWorkspace, { type SupportStatementSheet } from './SupportLaborStatementWorkspace';
import { createEmptyRow } from './utils/laborStatementWorkbook';
import { manpowerService, Worker } from '../../services/manpowerService';
import { primaryAccountService, PrimaryAccountSetting } from '../../services/primaryAccountService';
import { createLaborStatementImages } from './utils/laborStatementOutput';

jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanyByName: async () => null } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportsByRange: async () => [{
    date: '2026-10-01', siteId: 'test-site', siteName: '가상현장',
    workers: mockWorkers.map(worker => ({ workerId: worker.id, name: worker.name, manDay: 1, unitPrice: 100000 }))
}] } }));
jest.mock('../../components/accounts/PagePrimaryAccountCard', () => () => null);
jest.mock('../../services/statementOutputService', () => ({ statementOutputService: { upsertOutput: jest.fn() } }));
jest.mock('../../services/primaryAccountService', () => ({ primaryAccountService: { subscribe: jest.fn() } }));
jest.mock('./LaborStatementImagePreview', () => () => <div>가상 공유 미리보기</div>);
jest.mock('./utils/laborStatementOutput', () => ({
    ...jest.requireActual('./utils/laborStatementOutput'),
    createLaborStatementImages: jest.fn(),
}));
jest.mock('file-saver', () => ({ saveAs: jest.fn() }));
jest.mock('html2canvas', () => jest.fn());

const delegate: PrimaryAccountSetting = {
    sourceType: 'custom', sourceId: '', sourceName: '가상', bankName: '위임은행', accountHolder: '가상회사', accountNumber: 'TEST-DELEGATE',
};
let changeLaborAccount: (value: PrimaryAccountSetting | null) => void;
let failLaborAccount: () => void;
const mockWorkers: Worker[] = ['가상작업자A', '가상작업자B'].map((name, index) => ({
    id: `test-worker-${index}`, name, laborStatementPayType: index === 0 ? 'direct' : 'delegate',
    bankName: '기본은행', accountHolder: name + '예금주', accountNumber: `TEST-BASIC-${index}`,
    directPayBankName: '직불은행', directPayAccountHolder: name + '직불예금주', directPayAccountNumber: `TEST-DIRECT-${index}`,
}));
const bulkCheckbox = () => within(screen.getByRole('group', { name: '보기 설정' })).getByRole('checkbox', { name: '전체 위임' });
const openStatement = async (fill = true) => {
    render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={['/?month=2026-10']}><LaborCostStatementGeneratorPage /></MemoryRouter>);
    await screen.findByRole('option', { name: /가상작업자A/ });
    if (fill) {
        fireEvent.click(screen.getByRole('button', { name: '자동채우기' }));
        await screen.findByDisplayValue('가상작업자A');
        await waitFor(() => expect(bulkCheckbox()).toBeEnabled());
    }
};

beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('payroll-labor-statement-defaults', JSON.stringify({ useWorkerMasterPayType: false }));
    (primaryAccountService.subscribe as jest.Mock).mockImplementation((receive, fail, scope = 'common') => {
        if (scope === 'labor-cost-statement-generator') {
            changeLaborAccount = receive;
            failLaborAccount = fail;
            receive(delegate);
        } else {
            receive(null);
        }
        return jest.fn();
    });
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(mockWorkers);
});

function openSupportStatement(workers = mockWorkers) {
    const sheets: SupportStatementSheet[] = ['가상 A현장', '가상 B현장'].map(siteName => ({
        id: siteName, siteName, label: siteName, siteId: siteName, aggregateId: 'sample', direction: '외부지원간곳',
        companyName: '가상 회사', counterpartyName: '가상 업체', teamName: '가상팀', additionalAmount: 0, remark: '',
        fallbackAccount: { bankName: '현장은행', accountHolder: '현장', accountNumber: 'SITE-ACCOUNT' },
        rows: workers.map((worker, i) => ({
            ...createEmptyRow(i + 1), workerId: worker.id!, workerName: worker.name, unitPrice: '230000', days: ['1'],
        })),
    }));
    return render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <SupportLaborStatementWorkspace month="2026-11" sheets={sheets} workers={workers} title="가상 외부지원"
            accountScope="support-team" onClose={jest.fn()} onMonthChange={jest.fn()} autoDownload={false}
            onDownloadSettled={jest.fn()} expenseError={false} refreshExpenses={jest.fn()} copy={jest.fn()} />
    </MemoryRouter>);
}

it('외부지원 계좌 일괄 적용과 복원은 현재 현장의 작업자만 바꾸고 수기 직불계좌·수정 공수를 지킨다', () => {
    openSupportStatement();
    const bar = within(screen.getByRole('group', { name: '계좌 일괄 적용' }));
    const choose = (name: string) => fireEvent.click(bar.getByRole('button', { name }));
    const accounts = () => screen.getAllByPlaceholderText('계좌번호').map(input => (input as HTMLInputElement).value);
    expect(bar.getByText('현재 현장 2행')).toBeInTheDocument();
    choose('기본계좌');
    expect(accounts().slice(0, 3)).toEqual(['TEST-BASIC-0', 'TEST-BASIC-1', '']);
    choose('직불계좌');
    expect(accounts().slice(0, 3)).toEqual(['TEST-DIRECT-0', 'TEST-DIRECT-1', '']);
    fireEvent.change(screen.getAllByPlaceholderText('계좌번호')[0], { target: { value: 'EDITED-DIRECT' } });
    choose('위임계좌');
    expect(accounts().slice(0, 3)).toEqual(['TEST-DELEGATE', 'TEST-DELEGATE', '']);
    choose('위임계좌');
    fireEvent.change(screen.getByLabelText('가상작업자A 1일 공수'), { target: { value: '0.5' } });
    choose('되돌리기');
    expect(accounts().slice(0, 3)).toEqual(['EDITED-DIRECT', 'TEST-DIRECT-1', '']);
    expect(screen.getByLabelText('가상작업자A 1일 공수')).toHaveValue('0.5');
    expect(bar.getByRole('button', { name: '되돌리기' })).toBeDisabled();
    choose('위임계좌');
    fireEvent.click(screen.getByRole('button', { name: '가상 A현장' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '가상 B현장' }));
    expect(accounts().slice(0, 2)).not.toEqual(['TEST-DELEGATE', 'TEST-DELEGATE']);
    expect(bar.getByRole('button', { name: '되돌리기' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '가상 B현장' }));
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '가상 A현장' }));
    expect(accounts().slice(0, 3)).toEqual(['TEST-DELEGATE', 'TEST-DELEGATE', '']);
});

it('대표계좌를 바꾸면 열린 외부지원 현장들의 위임 행과 엑셀만 갱신하고, 되돌려도 이전 대표계좌를 살리지 않는다', async () => {
    openSupportStatement();
    const choose = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
    const number = (i: number) => screen.getAllByPlaceholderText('계좌번호')[i];
    choose('위임계좌');
    expect(number(0)).toHaveValue('TEST-DELEGATE');
    fireEvent.change(screen.getByLabelText('가상작업자A 1일 공수'), { target: { value: '0.5' } });
    choose('기본계좌');
    act(() => changeLaborAccount({ ...delegate, accountNumber: 'FIRST-CHANGE' }));
    expect(number(0)).toHaveValue('TEST-BASIC-0');
    choose('되돌리기');
    expect(number(0)).toHaveValue('FIRST-CHANGE');
    choose('가상 A현장');
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '가상 B현장' }));
    choose('직불계좌');
    fireEvent.change(number(1), { target: { value: 'EDITED-DIRECT' } });
    fireEvent.click(screen.getAllByRole('radio', { name: '위임' })[0]);
    act(() => changeLaborAccount({ ...delegate, bankName: '신규은행', accountHolder: '신규예금주', accountNumber: 'NEW-DELEGATE' }));
    expect(number(0)).toHaveValue('NEW-DELEGATE');
    expect(number(1)).toHaveValue('EDITED-DIRECT');
    expect(number(2)).toHaveValue('');
    expect(screen.getByDisplayValue('신규은행')).toBeVisible();
    expect(screen.getByDisplayValue('신규예금주')).toBeVisible();
    choose('가상 B현장');
    fireEvent.click(within(screen.getByRole('listbox')).getByRole('option', { name: '가상 A현장' }));
    expect(number(0)).toHaveValue('NEW-DELEGATE');
    expect(number(1)).toHaveValue('NEW-DELEGATE');
    expect(screen.getByLabelText('가상작업자A 1일 공수')).toHaveValue('0.5');
    choose('전체 현장 엑셀 저장');
    await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1));
    const workbook = await savedWorkbook();
    expect(workbook.worksheets).toHaveLength(2);
    for (const sheet of workbook.worksheets) {
        const values = JSON.stringify(sheet.getSheetValues());
        expect(values).toContain('NEW-DELEGATE');
        expect(values).not.toMatch(/TEST-DELEGATE|FIRST-CHANGE|SITE-ACCOUNT/);
    }
    expect(JSON.stringify(workbook.worksheets[1].getSheetValues())).toContain('EDITED-DIRECT');
});

it('연동 계좌를 잃으면 현장 계좌로 대체하지 않고 이전 전체 표 이미지도 닫는다', async () => {
    (createLaborStatementImages as jest.Mock).mockResolvedValue([new File([], 'sample.png')]);
    openSupportStatement();
    fireEvent.click(screen.getByRole('button', { name: '위임계좌' }));
    fireEvent.click(screen.getByRole('button', { name: '이미지 공유' }));
    expect(await screen.findByText('가상 공유 미리보기')).toBeInTheDocument();
    act(() => changeLaborAccount(null));
    expect(screen.queryByText('가상 공유 미리보기')).not.toBeInTheDocument();
    expect(screen.getAllByPlaceholderText('계좌번호')[0]).toHaveValue('');
    expect(screen.queryByDisplayValue('SITE-ACCOUNT')).not.toBeInTheDocument();
    act(() => changeLaborAccount({ ...delegate, accountNumber: 'RECOVERED' }));
    expect(screen.getAllByDisplayValue('RECOVERED')).toHaveLength(2);
});

it('이미지를 만드는 중 대표계좌가 바뀌면 변경 전 파일을 저장하지 않는다', async () => {
    let finish!: (files: File[]) => void;
    (createLaborStatementImages as jest.Mock).mockReturnValueOnce(new Promise<File[]>(resolve => { finish = resolve; }));
    openSupportStatement();
    fireEvent.click(screen.getByRole('button', { name: '위임계좌' }));
    fireEvent.click(screen.getByRole('button', { name: 'PNG 저장' }));
    act(() => changeLaborAccount({ ...delegate, accountNumber: 'UPDATED' }));
    await act(async () => finish([new File([], 'previous.png')]));
    expect(saveAs).not.toHaveBeenCalled();
    expect(screen.getByText(/대표계좌가 변경되었습니다/)).toBeVisible();
});

it('외부지원의 미등록 직불계좌는 다른 계좌로 대체하지 않고 경고하며 대표계좌 조회 실패 시 일괄 전환하지 않는다', () => {
    openSupportStatement([{ ...mockWorkers[0], directPayAccountNumber: '' }]);
    const bar = within(screen.getByRole('group', { name: '계좌 일괄 적용' }));
    fireEvent.click(bar.getByRole('button', { name: '직불계좌' }));
    expect(bar.getByRole('status')).toHaveTextContent('1행');
    expect(screen.getAllByPlaceholderText('계좌번호')[0]).toHaveValue('');
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    act(() => failLaborAccount());
    fireEvent.click(bar.getByRole('button', { name: '위임계좌' }));
    expect(screen.getAllByRole('radio', { name: '직불' })[0]).toBeChecked();
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
});

it('이름이 있는 모든 행에 위임계좌를 적용하고 빈 행·공수·금액은 보존하며 엑셀에도 반영한다', async () => {
    await openStatement();
    fireEvent.click(screen.getAllByRole('radio', { name: '직불' })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: '위임' })[1]);
    fireEvent.change(screen.getAllByPlaceholderText('이름')[2], { target: { value: '가상수기작업자' } });
    fireEvent.change(screen.getAllByPlaceholderText('이름')[3], { target: { value: '   ' } });
    expect(bulkCheckbox()).not.toBeChecked();
    expect(screen.queryByRole('button', { name: '전체 위임' })).not.toBeInTheDocument();
    expect(screen.queryByText('지급구분 일괄 변경')).not.toBeInTheDocument();
    fireEvent.click(bulkCheckbox());
    expect(bulkCheckbox()).toBeChecked();
    expect(screen.getAllByDisplayValue('TEST-DELEGATE')).toHaveLength(3);
    expect(screen.getAllByRole('radio', { name: '위임' }).filter(radio => (radio as HTMLInputElement).checked)).toHaveLength(3);
    expect(screen.getAllByRole('radio', { name: '기본' })[3]).toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: '엑셀 저장' }));
    await waitFor(() => expect(saveAs).toHaveBeenCalledTimes(1));
    const workbook = await savedWorkbook();
    const rows = workbook.worksheets[0].getSheetValues() as unknown[][];
    for (const name of ['가상작업자A', '가상작업자B', '가상수기작업자']) {
        const row = rows.find(values => values?.includes(name));
        expect(row).toBeDefined();
        expect(row).toContain('TEST-DELEGATE');
        expect(JSON.stringify(row)).toContain('위임');
    }
    for (const worker of mockWorkers) {
        const row = rows.find(values => values?.includes(worker.name));
        expect(row).toContain(1);
        expect(row).toContain(100000);
    }
    expect(JSON.stringify(rows)).not.toContain('TEST-BASIC');
    expect(JSON.stringify(rows)).not.toContain('TEST-DIRECT');
});

async function savedWorkbook() {
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
        const reader = new FileReader(); reader.onload = () => resolve(reader.result as ArrayBuffer);
        reader.onerror = reject; reader.readAsArrayBuffer((saveAs as unknown as jest.Mock).mock.calls[0][0]);
    });
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(bytes);
    return workbook;
}

it('전체 위임 체크를 해제하면 수정한 직불계좌와 기본계좌를 복원한다', async () => {
    await openStatement();
    fireEvent.click(screen.getAllByRole('radio', { name: '직불' })[0]);
    fireEvent.change(screen.getByDisplayValue('TEST-DIRECT-0'), { target: { value: 'TEST-EDITED-DIRECT' } });
    fireEvent.click(bulkCheckbox());
    expect(bulkCheckbox()).toBeChecked();
    fireEvent.click(bulkCheckbox());
    expect(screen.getAllByRole('radio', { name: '직불' })[0]).toBeChecked();
    expect(screen.getByDisplayValue('TEST-EDITED-DIRECT')).toBeVisible();
    expect(screen.getAllByRole('radio', { name: '기본' })[1]).toBeChecked();
    expect(screen.getByDisplayValue('TEST-BASIC-1')).toBeVisible();
    expect(bulkCheckbox()).not.toBeChecked();
});

it('계좌 열이 숨겨져 있어도 전체 위임을 사용할 수 있고 적용 결과를 표시한다', async () => {
    await openStatement();
    fireEvent.click(screen.getByRole('checkbox', { name: '계좌/지급구분' }));
    expect(screen.queryByRole('radio', { name: '위임' })).not.toBeInTheDocument();
    fireEvent.click(bulkCheckbox());
    expect(screen.getByRole('checkbox', { name: '계좌/지급구분' })).toBeChecked();
    expect(screen.getAllByDisplayValue('TEST-DELEGATE')).toHaveLength(2);
});

it('빈 명세서는 일괄 변경할 수 없고 대표계좌 조회 실패 시 기존 지급구분을 보존한다', async () => {
    await openStatement(false);
    expect(bulkCheckbox()).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '자동채우기' }));
    await screen.findByDisplayValue('가상작업자A');
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => undefined);
    act(() => failLaborAccount());
    fireEvent.click(bulkCheckbox());
    expect(screen.getByDisplayValue('TEST-BASIC-0')).toBeVisible();
    expect(bulkCheckbox()).not.toBeChecked();
    expect(alert).toHaveBeenCalledTimes(1);
    alert.mockRestore();
});

it('DB 직불여부 조회 중에는 일괄 변경을 막고 조회 완료 후에는 전체 위임을 우선 적용한다', async () => {
    await openStatement();
    let finishRefresh!: (workers: Worker[]) => void;
    (manpowerService.getWorkers as jest.Mock).mockReturnValueOnce(new Promise(resolve => { finishRefresh = resolve; }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'DB 직불여부 적용' }));
    expect(bulkCheckbox()).toBeDisabled();
    await act(async () => finishRefresh(mockWorkers));
    expect(bulkCheckbox()).toBeEnabled();
    fireEvent.click(bulkCheckbox());
    expect(screen.getAllByDisplayValue('TEST-DELEGATE')).toHaveLength(2);
    expect(screen.getByRole('checkbox', { name: 'DB 직불여부 적용' })).toBeChecked();
});


it('체크 해제는 기존 개별 위임을 유지하고 일괄 적용 후 수정한 단가를 보존한다', async () => {
    await openStatement();
    fireEvent.click(screen.getAllByRole('radio', { name: '위임' })[1]);
    fireEvent.click(bulkCheckbox());
    fireEvent.change(screen.getAllByDisplayValue('100,000')[0], { target: { value: '130000' } });
    fireEvent.click(bulkCheckbox());
    expect(screen.getAllByRole('radio', { name: '기본' })[0]).toBeChecked();
    expect(screen.getAllByRole('radio', { name: '위임' })[1]).toBeChecked();
    expect(screen.getByDisplayValue('130,000')).toBeVisible();
    expect(bulkCheckbox()).not.toBeChecked();
});

it('자동채우기 후 전체 위임 해제 시 이전 명세서의 지급구분을 복원하지 않는다', async () => {
    await openStatement();
    fireEvent.click(screen.getAllByRole('radio', { name: '직불' })[0]);
    fireEvent.click(bulkCheckbox());
    fireEvent.click(screen.getByRole('button', { name: '자동채우기' }));
    await screen.findByDisplayValue('TEST-BASIC-0');
    fireEvent.click(screen.getAllByRole('radio', { name: '위임' })[0]);
    fireEvent.click(screen.getAllByRole('radio', { name: '위임' })[1]);
    expect(bulkCheckbox()).toBeChecked();
    fireEvent.click(bulkCheckbox());
    expect(screen.getByDisplayValue('TEST-BASIC-0')).toBeVisible();
    expect(screen.getByDisplayValue('TEST-BASIC-1')).toBeVisible();
    expect(bulkCheckbox()).not.toBeChecked();
});
