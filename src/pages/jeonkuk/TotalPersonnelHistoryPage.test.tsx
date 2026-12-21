import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import * as XLSX from 'xlsx-js-style';
import TotalPersonnelHistoryPage from './TotalPersonnelHistoryPage';
import { dailyReportService } from '../../services/dailyReportService';
import { companyService } from '../../services/companyService';
import { manpowerService } from '../../services/manpowerService';
import { teamService } from '../../services/teamService';
import { teamSettlementService } from '../../services/teamSettlementService';

jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getReportWorkerRowsByRange: jest.fn() } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: jest.fn() } }));
jest.mock('../../services/teamSettlementService', () => ({ teamSettlementService: { getTeamDisplayOrder: jest.fn() } }));
jest.mock('../../components/common/OutputManagementTabs', () => () => null);
jest.mock('xlsx-js-style', () => ({ ...jest.requireActual('xlsx-js-style'), writeFile: jest.fn() }));

const workers = [
    { id: 'monthly-a', name: '가상작업자', teamId: 'team-a', salaryModel: '월급제', idNumber: '0000003000000' },
    { id: 'monthly-b', name: '나머지작업자', teamId: 'team-a', salaryModel: '월급제' },
    { id: 'daily', name: '일급작업자', teamId: 'team-a', salaryModel: '일급제' },
    { id: 'other', name: '타팀작업자', teamId: 'team-b', salaryModel: '월급제' },
];
const reportRows = workers.map(worker => ({
    workerId: worker.id, workerName: worker.name, workerTeamId: worker.teamId, salaryModel: worker.salaryModel,
    manDay: 1, unitPrice: 200000, amount: 200000, paymentType: '노무',
}));

beforeEach(() => {
    jest.clearAllMocks();
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue([]);
    (teamService.getTeams as jest.Mock).mockResolvedValue([
        { id: 'team-a', name: '검증팀', companyId: 'company' },
        { id: 'team-b', name: '다른팀', companyId: 'company' },
    ]);
    (companyService.getCompanies as jest.Mock).mockResolvedValue([{ id: 'company', name: '청연이엔지' }]);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue(workers);
    (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mockResolvedValue(reportRows);
});

const renderPage = async () => {
    render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><TotalPersonnelHistoryPage /></MemoryRouter>);
    await waitFor(() => expect(screen.getByRole('button', { name: '조회' })).toBeEnabled());
};

const searchMonthlyTeam = async () => {
    fireEvent.change(screen.getByLabelText('급여방식'), { target: { value: '월급제' } });
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-09-01' } });
    fireEvent.change(screen.getByLabelText('조회 종료일'), { target: { value: '2026-09-30' } });
    fireEvent.click(screen.getByRole('button', { name: '검증팀 선택' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '조회화면 Excel' })).toBeEnabled());
};

const downloadedSheet = () => (XLSX.writeFile as jest.Mock).mock.calls.at(-1)[0].Sheets['인원전체내역'] as XLSX.WorkSheet;

test('팀·월급제 조회 결과와 정렬·전체 합계를 그대로 내려받고 세무용은 유지한다', async () => {
    await renderPage();
    expect(screen.getByRole('button', { name: '조회화면 Excel' })).toBeDisabled();
    await searchMonthlyTeam();
    expect(screen.queryByText('일급작업자')).not.toBeInTheDocument();
    expect(screen.queryByText('타팀작업자')).not.toBeInTheDocument();
    expect(within(screen.getByRole('table')).getByText('000000-3000000')).toBeInTheDocument();
    expect(within(screen.getByRole('table')).queryByText(/\*{6}/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '이름 ㄱ→ㅎ' }));
    fireEvent.click(screen.getByRole('button', { name: '조회화면 Excel' }));
    const sheet = downloadedSheet();
    const tableRows = within(screen.getByRole('table')).getAllByRole('row');
    // Every displayed data cell must match Excel's formatted value, including full resident numbers and units.
    tableRows.slice(2, -1).forEach((row, r) => {
        within(row).getAllByRole('cell').forEach((cell, c) => {
            expect(XLSX.utils.format_cell(sheet[XLSX.utils.encode_cell({ r: r + 2, c })])).toBe(cell.textContent);
        });
    });
    expect(sheet.B3.v).toBe('나머지작업자');
    expect(sheet.B4.v).toBe('가상작업자');
    expect(sheet.L5.v).toBe(400000);
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '세무용 Excel' }));
    expect(downloadedSheet()['!ref']).toBe('A1:D3');
    expect(downloadedSheet().C3.v).toBe('000000-3000000');
});

test('팀 전환 후 미적용한 날짜와 급여방식은 다운로드에 섞이지 않는다', async () => {
    await renderPage();
    await searchMonthlyTeam();
    fireEvent.click(screen.getByRole('button', { name: '다른팀 선택' }));
    await within(screen.getByRole('table')).findByText('타팀작업자');
    fireEvent.change(screen.getByLabelText('급여방식'), { target: { value: '일급제' } });
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-08-01' } });
    fireEvent.click(screen.getByRole('button', { name: '조회화면 Excel' }));
    expect(XLSX.writeFile).toHaveBeenLastCalledWith(expect.anything(), '인원전체내역_조회화면_2026-09-01_2026-09-30.xlsx');
    expect(downloadedSheet().B3.v).toBe('타팀작업자');
    expect(downloadedSheet().E3.v).toBe('월급제');
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(1);
});

test('재조회 중이거나 조회 결과가 없으면 다운로드할 수 없다', async () => {
    await renderPage();
    await searchMonthlyTeam();
    let resolveRows!: (value: never[]) => void;
    (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mockReturnValueOnce(new Promise(resolve => { resolveRows = resolve; }));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    expect(screen.getByRole('button', { name: '조회화면 Excel' })).toBeDisabled();
    await act(async () => { resolveRows([]); });
    expect(screen.getByText('조회된 데이터가 없습니다.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '조회화면 Excel' })).toBeDisabled();
    expect(XLSX.writeFile).not.toHaveBeenCalled();
});

test('팀 선택과 전체 팀은 조회 버튼 없이 한 번 받은 자료를 전환하고 직접 조회하면 갱신한다', async () => {
    await renderPage();
    await searchMonthlyTeam();
    const table = within(screen.getByRole('table'));
    fireEvent.click(screen.getByRole('button', { name: '다른팀 선택' }));
    expect(await table.findByText('타팀작업자')).toBeVisible();
    expect(table.queryByText('가상작업자')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '전체 팀' }));
    expect(await table.findByText('가상작업자')).toBeVisible();
    expect(table.getByText('타팀작업자')).toBeVisible();
    expect(table.queryByText('일급작업자')).not.toBeInTheDocument();
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await table.findByText('타팀작업자');
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(2);
});

test('빠른 팀 전환과 날짜 변경에서 늦게 도착한 이전 조회를 무시한다', async () => {
    await renderPage();
    let resolveOld!: (value: never[]) => void;
    const read = dailyReportService.getReportWorkerRowsByRange as jest.Mock;
    read.mockReturnValueOnce(new Promise(resolve => { resolveOld = resolve; }));
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-01-01' } });
    fireEvent.change(screen.getByLabelText('조회 종료일'), { target: { value: '2026-01-31' } });
    fireEvent.click(screen.getByRole('button', { name: '검증팀 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '다른팀 선택' }));
    expect(read).toHaveBeenCalledTimes(1);
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-01-02' } });
    fireEvent.click(screen.getByRole('button', { name: '다른팀 선택' }));
    const table = within(screen.getByRole('table'));
    expect(await table.findByText('타팀작업자')).toBeVisible();
    await act(async () => { resolveOld([]); });
    expect(table.getByText('타팀작업자')).toBeVisible();
    expect(table.queryByText('가상작업자')).not.toBeInTheDocument();
    expect(read).toHaveBeenLastCalledWith({ startDate: '2026-01-02', endDate: '2026-01-31' });
});

test('잘못된 기간은 팀 선택으로도 조회할 수 없다', async () => {
    await renderPage();
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2030-02-01' } });
    fireEvent.change(screen.getByLabelText('조회 종료일'), { target: { value: '2030-01-01' } });
    fireEvent.click(screen.getByRole('button', { name: '검증팀 선택' }));
    expect(screen.getByText('시작일은 종료일보다 늦을 수 없습니다.')).toBeVisible();
    expect(dailyReportService.getReportWorkerRowsByRange).not.toHaveBeenCalled();
});
