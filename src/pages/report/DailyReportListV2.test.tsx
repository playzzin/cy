import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import Swal from 'sweetalert2';
import DailyReportListV2 from './DailyReportListV2';
import { DailyReport, dailyReportService, toDailyReportWorkerRows } from '../../services/dailyReportService';
import { captureDailyReportListImage } from './dailyReportListImage';
import { reserveImageClipboardWrite } from '../../utils/taxInvoiceClipboard';
import { confirm, toast } from '../../utils/swal';
import { useWorkerAccessScope } from '../../hooks/useWorkerAccessScope';
import { manpowerService } from '../../services/manpowerService';

jest.mock('./dailyReportListImage', () => ({ captureDailyReportListImage: jest.fn() }));
jest.mock('../../utils/taxInvoiceClipboard', () => ({ reserveImageClipboardWrite: jest.fn() }));

jest.mock('../../services/dailyReportService', () => ({
    dailyReportService: { getReportWorkerRowsByRange: jest.fn(), applyReportEdits: jest.fn() },
    toDailyReportWorkerRows: jest.fn(),
}));
jest.mock('../../services/teamService', () => ({
    teamService: { getTeams: async () => [
        { id: 'team', name: '테스트 팀' }, { id: 'team-a', name: '가팀' }, { id: 'team-b', name: '나팀' },
    ] },
}));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/companyService', () => ({ companyService: { getActiveCompanies: async () => [] } }));
jest.mock('../../services/dailyReportTransferService', () => ({ dailyReportTransferService: { exportRowsToExcel: jest.fn() } }));
jest.mock('../../services/fileTransferAuditService', () => ({ fileTransferAuditService: { log: jest.fn() } }));
jest.mock('../../utils/swal', () => ({
    confirm: { save: jest.fn(), batch: jest.fn(), delete: jest.fn() },
    toast: { success: jest.fn(), warning: jest.fn(), error: jest.fn(), info: jest.fn(), updated: jest.fn(), deleted: jest.fn() },
}));
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));
jest.mock('framer-motion', () => {
    const React = require('react');
    return { motion: { div: React.forwardRef(({ children, variants, initial, animate, ...props }: any, ref: any) => <div ref={ref} {...props}>{children}</div>) } };
});
jest.mock('../../hooks/useWorkerAccessScope', () => ({
    useWorkerAccessScope: jest.fn(),
    workerAccessMatchesReportRow: () => true, workerAccessMatchesSite: () => true,
    workerAccessMatchesTeam: () => true, workerAccessMatchesWorker: () => true,
}));

let reports: DailyReport[];
const makeReport = (index: number, workers = [index], changes: Partial<DailyReport> = {}): DailyReport => ({
    id: `report-${index}`, date: '2026-09-29',
    siteId: 'site', siteName: '테스트 현장', teamId: 'team', teamName: '테스트 팀',
    responsibleTeamId: 'team', responsibleTeamName: '테스트 팀',
    totalManDay: workers.length, totalAmount: workers.length * 100,
    workers: workers.map(worker => ({
        workerId: `worker-${worker}`, name: `테스트 작업자 ${String(worker).padStart(3, '0')}`, status: 'attendance',
        salaryModel: '일급제', manDay: 1, unitPrice: 100, workContent: '',
    })),
    ...changes,
});

const reportRows = (data: DailyReport[], includeOriginal = false) => data.flatMap(report => {
    const { id, workers, ...fields } = report;
    return (workers.length ? workers : [null]).map((worker, index) => ({
        ...fields, ...worker,
        reportId: id, isEmptyReport: !worker, workerIndex: worker ? index : undefined,
        workerId: worker?.workerId ?? `__empty__:${id}`, workerName: worker?.name ?? '작업자 없음',
        manDay: worker?.manDay ?? 0, unitPrice: worker?.unitPrice ?? 0, amount: worker ? worker.manDay * (worker.unitPrice ?? 0) : 0,
        ...(includeOriginal ? { originalReport: report } : {}),
    }));
});

const applyEdits = dailyReportService.applyReportEdits as jest.Mock;
const saved = (data: DailyReport[]) => ({
    updatedReportCount: data.length, deletedReportCount: 0, updatedWorkerCount: 0, deletedWorkerCount: 0, reports: data,
});
const editRow = (worker: number | 'empty') => within(screen.getAllByRole('row').find(row => worker === 'empty'
    ? within(row).queryByText('작업자 행 없음')
    : within(row).queryByDisplayValue(`테스트 작업자 ${String(worker).padStart(3, '0')}`))!);
const change = (field: HTMLElement, value: string) => fireEvent.change(field, { target: { value } });
const startEditing = async () => {
    mount();
    await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '수정모드' }));
};

const Location = () => <output data-testid="location">{useLocation().search}</output>;
const mount = (query = 'date=2026-09-29') => render(<MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }} initialEntries={[`/reports/daily?tab=list-v2&${query}`]}>
    <Location /><Link to="/other">다른 화면</Link>
    <Routes><Route path="/reports/daily" element={<DailyReportListV2 />} /><Route path="/other" element={<p>이동 완료</p>} /></Routes>
</MemoryRouter>);

beforeEach(() => {
    jest.clearAllMocks(); sessionStorage.clear(); localStorage.clear();
    reports = [makeReport(0), makeReport(1)];
    (useWorkerAccessScope as jest.Mock).mockReturnValue({ mode: 'all', loading: false, workerIds: [], workerUids: [], workerNames: [], teamIds: [] });
    [confirm.save, confirm.batch, confirm.delete].forEach(fn => (fn as jest.Mock).mockResolvedValue({ isConfirmed: true }));
    applyEdits.mockReset();
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([]);
    (captureDailyReportListImage as jest.Mock).mockResolvedValue(new Blob(['image'], { type: 'image/png' }));
    (reserveImageClipboardWrite as jest.Mock).mockReturnValue({ complete: jest.fn(), cancel: jest.fn(), result: Promise.resolve({ ok: true }) });
    Object.defineProperty(window, 'matchMedia', { writable: true, value: jest.fn(() => ({ matches: false, addEventListener: jest.fn(), removeEventListener: jest.fn() })) });
    (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mockImplementation(async ({ includeOriginal }) => reportRows(reports, includeOriginal));
    (toDailyReportWorkerRows as jest.Mock).mockImplementation(reportRows);
});

test('화면 복사는 현재 페이지의 필터·정렬 결과와 조회 범위를 전달한다', async () => {
    reports = Array.from({ length: 205 }, (_, index) => makeReport(index));
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));
    fireEvent.click(screen.getByRole('button', { name: '화면 복사' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('100건')));
    const [element, context] = (captureDailyReportListImage as jest.Mock).mock.calls[0];
    expect(within(element).getByText('테스트 작업자 100')).toBeInTheDocument();
    expect(within(element).queryByText('테스트 작업자 000')).toBeNull();
    expect(context).toEqual({ period: '2026-09-29 ~ 2026-09-29', filters: [], rangeLabel: '2 / 3페이지 · 101–200 / 205건' });
    fireEvent.change(screen.getByLabelText('작업자 이름 검색'), { target: { value: '204' } });
    fireEvent.click(screen.getByRole('button', { name: '화면 복사' }));
    await waitFor(() => expect(captureDailyReportListImage).toHaveBeenCalledTimes(2));
    expect(within(element).queryByText('테스트 작업자 100')).toBeNull();
    expect(within(element).getByText('테스트 작업자 204')).toBeInTheDocument();
    expect((captureDailyReportListImage as jest.Mock).mock.calls[1][1].filters.join(' ')).toContain('204');
});

test('복사 중에는 중복 실행하지 않고 이미지 생성 전에 클립보드를 예약한다', async () => {
    let finish!: (blob: Blob) => void;
    (captureDailyReportListImage as jest.Mock).mockImplementation(() => new Promise<Blob>(resolve => { finish = resolve; }));
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '화면 복사' }));
    expect(screen.getByRole('button', { name: '복사 중…' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '복사 중…' }));
    expect(captureDailyReportListImage).toHaveBeenCalledTimes(1);
    expect((reserveImageClipboardWrite as jest.Mock).mock.invocationCallOrder[0]).toBeLessThan((captureDailyReportListImage as jest.Mock).mock.invocationCallOrder[0]);
    finish(new Blob(['image'], { type: 'image/png' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '화면 복사' })).toBeEnabled());
});

test('모바일 복사는 현재 표시된 카드 수를 안내한다', async () => {
    reports = Array.from({ length: 85 }, (_, index) => makeReport(index));
    (window.matchMedia as jest.Mock).mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '화면 복사' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('40건')));
    expect((captureDailyReportListImage as jest.Mock).mock.calls[0][1].rangeLabel).toBe('현재 표시된 40 / 85건');
});

test('조회 중·빈 결과·수정 모드에서는 복사를 막는다', async () => {
    const view = mount();
    expect(screen.getByRole('button', { name: '화면 복사' })).toBeDisabled();
    await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '수정모드' }));
    expect(screen.getByRole('button', { name: '화면 복사' })).toBeDisabled();
    view.unmount(); reports = []; mount();
    await screen.findByText('조회된 작업자 내역이 없습니다');
    expect(screen.getByRole('button', { name: '화면 복사' })).toBeDisabled();
    expect(captureDailyReportListImage).not.toHaveBeenCalled();
});

test.each(['capture', 'permission', 'unsupported'])('복사 실패(%s)는 성공으로 안내하지 않고 재시도를 허용한다', async failure => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    if (failure === 'capture') (captureDailyReportListImage as jest.Mock).mockRejectedValueOnce(new Error('render failed'));
    if (failure === 'permission') (reserveImageClipboardWrite as jest.Mock).mockReturnValueOnce({ complete: jest.fn(), cancel: jest.fn(), result: Promise.resolve({ ok: false, error: new DOMException('denied', 'NotAllowedError') }) });
    if (failure === 'unsupported') (reserveImageClipboardWrite as jest.Mock).mockReturnValueOnce(null);
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '화면 복사' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(toast.success).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: '화면 복사' })).toBeEnabled();
    error.mockRestore();
});

test('월별 조회 중 자정이 지나도 어제는 클릭한 시점 기준 하루만 조회한다', async () => {
    jest.useFakeTimers();
    try {
        jest.setSystemTime(new Date(2024, 1, 29, 23, 58));
        mount();
        await screen.findByText('테스트 작업자 000');
        fireEvent.click(screen.getByRole('button', { name: '이달' }));
        await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent('dateMode=month'));
        jest.setSystemTime(new Date(2024, 2, 1, 0, 2));
        fireEvent.click(screen.getByRole('button', { name: '어제' }));
        await waitFor(() => expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenLastCalledWith(
            expect.objectContaining({ startDate: '2024-02-29', endDate: '2024-02-29' })));
        expect(screen.getByLabelText('조회 시작일')).toHaveValue('2024-02-29');
        expect(screen.getByLabelText('조회 종료일')).toHaveValue('2024-02-29');
        expect(screen.getByRole('button', { name: '어제' })).toHaveAttribute('aria-pressed', 'true');
    } finally {
        jest.useRealTimers();
    }
});

test('날짜 링크는 세션의 월간 모드보다 우선하며 잘못된 입력으로 조회하지 않는다', async () => {
    sessionStorage.setItem('output-management:daily-report-list-v2:v1', JSON.stringify({ dateQueryMode: 'month', startDate: '2026-08-01', endDate: '2026-08-31' }));
    mount(); await screen.findByText('테스트 작업자 000');
    expect(screen.getByRole('button', { name: '기간별' })).toHaveAttribute('aria-pressed', 'true');
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenLastCalledWith(expect.objectContaining({ startDate: '2026-09-29', endDate: '2026-09-29' }));
    const calls = (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mock.calls.length;
    fireEvent.change(screen.getByLabelText('조회 시작일'), { target: { value: '2026-02-30' } });
    fireEvent.blur(screen.getByLabelText('조회 시작일'));
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    expect(screen.getByLabelText('조회 시작일')).toHaveValue('2026-02-30');
    expect(screen.getByRole('alert')).toHaveTextContent('날짜');
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(calls);
});

test('월간 모드와 월 변경은 한 달 전체를 조회하고 새 정렬은 기본 방향으로 시작한다', async () => {
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '달별' }));
    await waitFor(() => expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenLastCalledWith(expect.objectContaining({ startDate: '2026-09-01', endDate: '2026-09-30' })));
    fireEvent.change(screen.getByLabelText('조회 월'), { target: { value: '2026-02' } });
    await waitFor(() => expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenLastCalledWith(expect.objectContaining({ startDate: '2026-02-01', endDate: '2026-02-28' })));
    fireEvent.click(screen.getByRole('button', { name: '이름순 오름차순 정렬' }));
    expect(screen.getByTestId('location')).toHaveTextContent('sort=name&order=asc');
});

test('전체 결과를 유지하며 표는 100행씩 표시하고 모바일에서는 표를 생성하지 않는다', async () => {
    reports = Array.from({ length: 205 }, (_, i) => makeReport(i));
    const view = mount(); await screen.findByText('테스트 작업자 000');
    expect(within(screen.getByRole('table')).getAllByRole('row')).toHaveLength(101);
    expect(screen.getByRole('region', { name: /조회 결과 205건/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '다음 페이지' }));
    expect(screen.getByText('테스트 작업자 100')).toBeInTheDocument();
    expect(screen.queryByText('테스트 작업자 000')).not.toBeInTheDocument();
    view.unmount();
    (window.matchMedia as jest.Mock).mockReturnValue({ matches: true, addEventListener: jest.fn(), removeEventListener: jest.fn() });
    mount(); await screen.findByText('테스트 작업자 000');
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(40);
});

test('미저장 입력은 종료 취소와 메뉴 이동 취소 후 유지하고 새 조회로 지워지지 않는다', async () => {
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '수정모드' }));
    fireEvent.change(screen.getAllByLabelText('작업내용')[0], { target: { value: '보존할 입력' } });
    (Swal.fire as jest.Mock).mockResolvedValue({ isConfirmed: false, isDenied: false });
    fireEvent.click(screen.getByRole('button', { name: '수정 종료' }));
    await waitFor(() => expect(Swal.fire).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByRole('button', { name: '수정 종료' })).toBeEnabled());
    expect(screen.getAllByLabelText('작업내용')[0]).toHaveValue('보존할 입력');
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByText('다른 화면'));
    expect(confirm).toHaveBeenCalled();
    expect(screen.queryByText('이동 완료')).not.toBeInTheDocument();
    const unload = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unload); expect(unload.defaultPrevented).toBe(true);
    const count = (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(count);
    confirm.mockRestore();
});

test.each(['team', 'self'])('조회 전용 범위(%s)는 원본을 요청하지 않고 편집 모드 진입을 막는다', async mode => {
    (useWorkerAccessScope as jest.Mock).mockReturnValue({
        mode, loading: false, workerIds: ['worker-0'], workerUids: [], workerNames: [], teamIds: ['team'],
    });
    await startEditing();
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledWith(expect.objectContaining({
        includeOriginal: false, teamIds: mode === 'team' ? ['team'] : undefined,
    }));
    expect(screen.getByRole('button', { name: '수정모드' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.queryByLabelText('작업내용')).toBeNull();
    expect(applyEdits).not.toHaveBeenCalled();
});

test('개별 행 저장 직후 재조회는 캐시 대신 최신 저장 데이터를 가져온다', async () => {
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '수정모드' }));
    fireEvent.change(screen.getAllByLabelText('공수')[0], { target: { value: '2' } });
    const updated = { ...reports[0], workers: [{ ...reports[0].workers[0], manDay: 2 }] };
    applyEdits.mockResolvedValueOnce(saved([updated]));
    const row = within(screen.getByRole('table')).getAllByRole('row')[1];
    fireEvent.click(within(row).getByTitle('저장'));
    await waitFor(() => expect(screen.getByRole('button', { name: '전체 저장 (0)' })).toBeDisabled());
    expect(screen.getAllByLabelText('공수')[0]).toHaveValue(2);
    reports[0] = updated;
    const count = (dailyReportService.getReportWorkerRowsByRange as jest.Mock).mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: '조회' }));
    await waitFor(() => expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledTimes(count + 1));
    await waitFor(() => expect(screen.getAllByLabelText('공수')[0]).toHaveValue(2));
});

test('개별 저장은 동일 날짜·현장의 담당팀과 작업자 변경을 함께 보내고 모든 행의 원본을 교체한다', async () => {
    reports = [
        makeReport(0, [0, 1]), makeReport(2), makeReport(3, []),
        makeReport(4, [4], { siteId: 'other-site' }), makeReport(5, [5], { date: '2026-09-28' }),
    ];
    await startEditing();
    expect(dailyReportService.getReportWorkerRowsByRange).toHaveBeenCalledWith(expect.objectContaining({ includeOriginal: true }));
    change(editRow(1).getByLabelText('작업내용'), '아직 저장하지 않은 입력');
    change(editRow(0).getByLabelText('현장소속팀'), 'team-a');
    change(editRow(0).getByLabelText('공수'), '1.5');
    const team = { responsibleTeamId: 'team-a', responsibleTeamName: '가팀' };
    const updated = reports.slice(0, 3).map(report => ({ ...report, ...team }));
    updated[0].workers = [{ ...reports[0].workers[0], manDay: 1.5 }, reports[0].workers[1]];
    applyEdits.mockResolvedValueOnce(saved(updated));
    fireEvent.click(editRow(0).getByTitle('저장'));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(applyEdits).toHaveBeenCalledTimes(1);
    expect(applyEdits.mock.calls[0][0]).toEqual({
        reportUpdates: updated.map(report => ({ reportId: report.id, updates: team })),
        workerUpdates: [{ reportId: 'report-0', workerId: 'worker-0', workerIndex: 0, updates: expect.objectContaining({ manDay: 1.5 }) }],
        originals: reportRows(reports.slice(0, 3), true), strictOriginalIds: ['report-0'],
    });
    expect(editRow(1).getByLabelText('작업내용')).toHaveValue('아직 저장하지 않은 입력');
    for (const worker of [0, 1, 2, 'empty'] as const) expect(editRow(worker).getByLabelText('현장소속팀')).toHaveValue('team-a');
    for (const worker of [4, 5]) expect(editRow(worker).getByLabelText('현장소속팀')).toHaveValue('team');

    change(editRow(2).getByLabelText('공수'), '2');
    change(editRow('empty').getByLabelText('작업내용'), '빈 일보 변경');
    applyEdits.mockResolvedValueOnce(saved(updated));
    fireEvent.click(screen.getByRole('button', { name: '전체 저장 (3)' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('3건 저장 완료'));
    expect(applyEdits).toHaveBeenCalledTimes(2);
    expect(applyEdits.mock.calls[1][0]).toEqual({
        reportUpdates: [{ reportId: 'report-3', updates: { workContent: '빈 일보 변경' } }],
        workerUpdates: [
            { reportId: 'report-0', workerId: 'worker-1', workerIndex: 1, updates: expect.objectContaining({ workContent: '아직 저장하지 않은 입력' }) },
            { reportId: 'report-2', workerId: 'worker-2', workerIndex: 0, updates: expect.objectContaining({ manDay: 2 }) },
        ],
        originals: reportRows(updated, true),
    });
});

test('전체 저장은 뒤쪽 행의 검증이 실패하면 앞쪽 변경도 전송하지 않고 입력을 모두 유지한다', async () => {
    await startEditing();
    change(editRow(0).getByLabelText('작업내용'), '정상 입력');
    change(editRow(1).getByLabelText('공수'), '-1');
    fireEvent.click(screen.getByRole('button', { name: '전체 저장 (2)' }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('공수')));
    expect(applyEdits).not.toHaveBeenCalled();
    expect(editRow(0).getByLabelText('작업내용')).toHaveValue('정상 입력');
    expect(editRow(1).getByLabelText('공수')).toHaveValue(-1);
    expect(toast.success).not.toHaveBeenCalled();
});

test('전체 저장은 같은 현장에 서로 다른 담당팀을 입력하면 덮어쓰지 않고 멈춘다', async () => {
    await startEditing();
    change(editRow(0).getByLabelText('현장소속팀'), 'team-a');
    change(editRow(1).getByLabelText('현장소속팀'), 'team-b');
    fireEvent.click(screen.getByRole('button', { name: '전체 저장 (2)' }));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('담당팀')));
    expect(applyEdits).not.toHaveBeenCalled();
    expect(editRow(0).getByLabelText('현장소속팀')).toHaveValue('team-a');
    expect(editRow(1).getByLabelText('현장소속팀')).toHaveValue('team-b');
});

test('작업내용만 수정하면 미지정 단가의 표시값 0과 화면 기본값을 저장하지 않는다', async () => {
    reports = [makeReport(0)];
    delete reports[0].workers[0].unitPrice;
    await startEditing();
    change(editRow(0).getByLabelText('작업내용'), '메모만 변경');
    applyEdits.mockResolvedValueOnce(saved(reports));
    fireEvent.click(editRow(0).getByTitle('저장'));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(applyEdits.mock.calls[0][0].workerUpdates[0].updates).toEqual({ workContent: '메모만 변경' });
});

test('작업자 중복 검사는 이번에 저장할 행의 변경만 반영한다', async () => {
    reports = [makeReport(0, [0, 1])];
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
        { id: 'worker-1', name: '테스트 작업자 001' }, { id: 'worker-2', name: '테스트 작업자 002' },
    ]);
    await startEditing();
    change(editRow(1).getByLabelText('작업자 이름'), '테스트 작업자 002');
    change(editRow(0).getByLabelText('작업자 이름'), '테스트 작업자 001');
    fireEvent.click(editRow(1).getByTitle('저장'));
    await waitFor(() => expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining('이미 등록된 작업자')));
    expect(applyEdits).not.toHaveBeenCalled();

    applyEdits.mockResolvedValueOnce(saved([makeReport(0, [1, 2])]));
    fireEvent.click(screen.getByRole('button', { name: '전체 저장 (2)' }));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith('2건 저장 완료'));
    expect(applyEdits).toHaveBeenCalledTimes(1);
    expect(applyEdits.mock.calls[0][0].workerUpdates).toEqual(expect.arrayContaining([
        expect.objectContaining({ workerId: 'worker-0', workerIndex: 0, updates: expect.objectContaining({ workerId: 'worker-1' }) }),
        expect.objectContaining({ workerId: 'worker-1', workerIndex: 1, updates: expect.objectContaining({ workerId: 'worker-2' }) }),
    ]));
});

test('빈 일보를 개별 수정할 때는 그 일보의 필드만 변경한다', async () => {
    reports = [makeReport(0), makeReport(1, [])];
    await startEditing();
    change(editRow('empty').getByLabelText('현장소속팀'), 'team-a');
    change(editRow('empty').getByLabelText('작업내용'), '변경 비고');
    const updates = { responsibleTeamId: 'team-a', responsibleTeamName: '가팀', workContent: '변경 비고' };
    applyEdits.mockResolvedValueOnce(saved([{ ...reports[1], ...updates }]));
    fireEvent.click(editRow('empty').getByTitle('저장'));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(applyEdits).toHaveBeenCalledWith({
        reportUpdates: [{ reportId: 'report-1', updates }], workerUpdates: [], originals: reportRows([reports[1]], true),
    });
    expect(editRow(0).getByLabelText('현장소속팀')).toHaveValue('team');
    expect(editRow('empty').getByLabelText('작업내용')).toHaveValue('변경 비고');
});

test('일괄 수정은 빈 일보·작업자·현장 변경을 함께 전송하고 충돌 후 선택과 입력을 유지한다', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    reports = [makeReport(0), makeReport(1, []), makeReport(2)];
    await startEditing();
    fireEvent.click(editRow(0).getByRole('checkbox'));
    fireEvent.click(editRow('empty').getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '일괄수정 (2)' }));
    change(screen.getByLabelText('일괄 공수'), '2');
    change(screen.getByLabelText('일괄 비고'), '일괄 변경');
    change(screen.getByLabelText('일괄 현장소속팀'), '가팀');
    const conflict = '다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.';
    applyEdits.mockRejectedValueOnce(new Error(conflict));
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(conflict));
    const team = { responsibleTeamId: 'team-a', responsibleTeamName: '가팀' };
    expect(applyEdits).toHaveBeenCalledTimes(1);
    expect(applyEdits).toHaveBeenCalledWith({
        reportUpdates: [
            { reportId: 'report-0', updates: team },
            { reportId: 'report-1', updates: { ...team, workContent: '일괄 변경' } },
            { reportId: 'report-2', updates: team },
        ],
        workerUpdates: [{ reportId: 'report-0', workerId: 'worker-0', workerIndex: 0, updates: { manDay: 2, workContent: '일괄 변경' } }],
        originals: reportRows(reports, true),
    });
    expect(toast.updated).not.toHaveBeenCalled();
    expect(editRow(0).getByRole('checkbox')).toBeChecked();
    expect(editRow('empty').getByRole('checkbox')).toBeChecked();
    expect(editRow(0).getByLabelText('공수')).toHaveValue(1);
    expect(screen.getByLabelText('일괄 비고')).toHaveValue('일괄 변경');
    expect(screen.getByLabelText('일괄 공수')).toHaveValue(2);

    const updated = reports.map(report => ({ ...report, ...team }));
    updated[0].workers = [{ ...reports[0].workers[0], manDay: 2, workContent: '일괄 변경' }];
    updated[1].workContent = '일괄 변경';
    applyEdits.mockResolvedValueOnce(saved(updated));
    fireEvent.click(screen.getByRole('button', { name: '적용' }));
    await waitFor(() => expect(toast.updated).toHaveBeenCalledWith('일보'));
    expect(applyEdits.mock.calls[1][0]).toEqual(applyEdits.mock.calls[0][0]);
    expect(screen.queryByLabelText('일괄 비고')).not.toBeInTheDocument();
    expect(editRow(0).getByLabelText('공수')).toHaveValue(2);
    expect(editRow('empty').getByLabelText('작업내용')).toHaveValue('일괄 변경');
    expect(editRow(2).getByLabelText('현장소속팀')).toHaveValue('team-a');
    error.mockRestore();
});

test('혼합 삭제는 성공한 뒤에만 임시 저장을 정리하고 남은 작업자의 입력과 바뀐 순번을 유지한다', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    const storageKey = 'dailyReportBoardInputDraft:2026-09-29';
    localStorage.setItem(storageKey, '유지할 초안');
    reports = [makeReport(0, [0, 1]), makeReport(2, [])];
    await startEditing();
    change(editRow(1).getByLabelText('작업내용'), '남은 행 수정');
    fireEvent.click(editRow(0).getByRole('checkbox'));
    fireEvent.click(editRow('empty').getByRole('checkbox'));
    applyEdits.mockRejectedValueOnce(new Error('delete failed'));
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(applyEdits).toHaveBeenCalledTimes(1);
    expect(applyEdits).toHaveBeenCalledWith({
        workerDeletes: [{ reportId: 'report-0', workerId: 'worker-0', workerIndex: 0 }],
        emptyReportIds: ['report-2'], originals: reportRows(reports, true), strictOriginalIds: ['report-0'],
    });
    expect(toast.deleted).not.toHaveBeenCalled();
    expect(editRow(0).getByRole('checkbox')).toBeChecked();
    expect(editRow('empty').getByRole('checkbox')).toBeChecked();
    expect(localStorage.getItem(storageKey)).toBe('유지할 초안');

    const remaining = makeReport(0, [1]);
    applyEdits.mockResolvedValueOnce({ ...saved([remaining]), deletedWorkerCount: 1, deletedReportCount: 1 });
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    await waitFor(() => expect(toast.deleted).toHaveBeenCalledWith('일보', 2));
    expect(screen.queryByText('작업자 행 없음')).toBeNull();
    expect(screen.queryByDisplayValue('테스트 작업자 000')).toBeNull();
    expect(editRow(1).getByLabelText('작업내용')).toHaveValue('남은 행 수정');
    expect(localStorage.getItem(storageKey)).toBeNull();

    applyEdits.mockResolvedValueOnce(saved([remaining]));
    fireEvent.click(editRow(1).getByTitle('저장'));
    await waitFor(() => expect(toast.success).toHaveBeenCalled());
    expect(applyEdits).toHaveBeenLastCalledWith({
        workerUpdates: [{ reportId: 'report-0', workerId: 'worker-1', workerIndex: 0, updates: expect.objectContaining({ workContent: '남은 행 수정' }) }],
        reportUpdates: [], originals: reportRows([remaining], true),
    });
    error.mockRestore();
});

test('개별 저장 확인 중에는 다른 행 저장·전체 저장·일괄 수정·삭제를 막고 취소 뒤 다시 허용한다', async () => {
    let cancel!: () => void;
    (confirm.save as jest.Mock).mockReturnValueOnce(new Promise(resolve => { cancel = () => resolve({ isConfirmed: false }); }));
    await startEditing();
    fireEvent.click(editRow(0).getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: '일괄수정 (1)' }));
    change(screen.getByLabelText('일괄 공수'), '2');
    change(editRow(0).getByLabelText('작업내용'), '저장할 입력');
    change(editRow(1).getByLabelText('작업내용'), '추가 입력');
    fireEvent.click(editRow(0).getByTitle('저장'));
    for (const button of [
        editRow(1).getByTitle('저장'),
        screen.getByRole('button', { name: '전체 저장 (2)' }),
        screen.getByRole('button', { name: '적용' }),
        screen.getByRole('button', { name: '삭제' }),
    ]) {
        expect(button).toBeDisabled();
        fireEvent.click(button);
    }
    expect(confirm.save).toHaveBeenCalledTimes(1);
    expect(confirm.batch).not.toHaveBeenCalled();
    expect(confirm.delete).not.toHaveBeenCalled();
    cancel();
    await waitFor(() => expect(editRow(1).getByTitle('저장')).toBeEnabled());
    expect(applyEdits).not.toHaveBeenCalled();
    expect(editRow(0).getByLabelText('작업내용')).toHaveValue('저장할 입력');
    expect(screen.getByLabelText('일괄 공수')).toHaveValue(2);
});

test('다른 현장소속팀을 저장할 때 미저장 입력이 남은 빈 일보도 원본 전체를 검증한다', async () => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    reports = [makeReport(0), makeReport(1, [])];
    await startEditing();
    change(editRow('empty').getByLabelText('작업내용'), '빈 일보 초안');
    change(editRow(0).getByLabelText('현장소속팀'), 'team-a');
    applyEdits.mockRejectedValueOnce({ code: 'functions/aborted' });
    fireEvent.click(editRow(0).getByTitle('저장'));
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(expect.stringContaining('다시 조회')));
    expect(applyEdits).toHaveBeenCalledWith(expect.objectContaining({
        strictOriginalIds: ['report-1'], originals: reportRows(reports, true),
    }));
    expect(editRow('empty').getByLabelText('작업내용')).toHaveValue('빈 일보 초안');
    expect(editRow(0).getByLabelText('현장소속팀')).toHaveValue('team-a');
    expect(screen.getByRole('button', { name: '전체 저장 (2)' })).toBeEnabled();
    error.mockRestore();
});

test.each([
    { code: 'functions/deadline-exceeded' },
    new Error('일보 저장 결과를 확인할 수 없습니다. 다시 조회해 주세요.'),
])('처리 여부가 불명확하면 단정하거나 자동 재전송하지 않고 입력을 유지한다 (%#)', async failure => {
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    await startEditing();
    change(editRow(0).getByLabelText('작업내용'), '확인할 변경');
    applyEdits.mockRejectedValueOnce(failure);
    fireEvent.click(editRow(0).getByTitle('저장'));
    await waitFor(() => expect(toast.info).toHaveBeenCalledWith(expect.stringContaining('다시 조회')));
    expect(applyEdits).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
    expect(toast.error).not.toHaveBeenCalled();
    expect(editRow(0).getByLabelText('작업내용')).toHaveValue('확인할 변경');
    error.mockRestore();
});

test('저장 후 종료가 실패하면 수정 모드와 입력을 유지한다', async () => {
    applyEdits.mockRejectedValueOnce(new Error('test write failure'));
    const error = jest.spyOn(console, 'error').mockImplementation(() => {});
    mount(); await screen.findByText('테스트 작업자 000');
    fireEvent.click(screen.getByRole('button', { name: '수정모드' }));
    fireEvent.change(screen.getAllByLabelText('작업내용')[0], { target: { value: '다시 저장할 입력' } });
    (Swal.fire as jest.Mock).mockResolvedValue({ isConfirmed: true });
    fireEvent.click(screen.getByRole('button', { name: '수정 종료' }));
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(applyEdits).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getAllByLabelText('작업내용')[0]).toHaveValue('다시 저장할 입력'));
    expect(screen.getByRole('button', { name: '수정 종료' })).toBeInTheDocument();
    error.mockRestore();
});
