import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import FieldSchedulePlannerPage from './FieldSchedulePlannerPage';
import { dailyReportService } from '../../services/dailyReportService';
import { dispatchService } from '../../services/dispatchService';
import { notifyResourceStatusChange } from '../../utils/resourceStatusChange';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'fixture-office', role: 'admin' } }) }));
jest.mock('../../hooks/useWorkerAccessScope', () => {
    const scope = { loading: false, mode: 'all', teamIds: [], teamNames: [], teamNameKeys: [] };
    return {
    useWorkerAccessScope: () => scope,
    workerAccessMatchesSchedule: () => true,
    workerAccessMatchesSite: () => true,
    workerAccessMatchesTeam: () => true,
    workerAccessMatchesWorker: () => true,
    };
});
jest.mock('../../services/dispatchService', () => ({ dispatchService: { getDispatchByDate: jest.fn() } }));
jest.mock('../../services/fieldScheduleRequestService', () => ({ fieldScheduleRequestService: {} }));
jest.mock('../../services/scheduleConfirmationBoardService', () => ({ scheduleConfirmationBoardService: {} }));
jest.mock('../../services/geminiService', () => ({ geminiService: {} }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { openEditor: jest.fn(), replaceReports: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [
    { id: 'retired', name: '기존퇴사작업자', status: '퇴사', isActive: false, teamId: 'team', teamName: '검증팀', unitPrice: 999999, payType: '일급제' },
    { id: 'restorable', name: '복원대상작업자', status: ' RETIRED ', teamId: 'team', teamName: '검증팀', payType: '일급제' },
    { id: 'active', name: '신규재직작업자', status: '재직', teamId: 'team', teamName: '검증팀', payType: '일급제' },
] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [
    { id: 'closed', name: '과거종료현장', status: 'completed', responsibleTeamId: 'team', responsibleTeamName: '검증팀' },
    { id: 'restorable-site', name: '복원대상현장', status: 'completed', responsibleTeamId: 'team' },
    { id: 'open', name: '신규진행현장', status: 'active', responsibleTeamId: 'team' },
] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [
    { id: 'team', name: '검증팀', type: '시공팀' },
    { id: 'support', name: '검증지원팀', type: '지원팀', supportRate: 75000 },
] } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../services/vehicleService', () => ({ vehicleService: { getVehicles: async () => [] } }));

beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    (dailyReportService.openEditor as jest.Mock).mockImplementation(async (date: string) => ({ date, version: 'v1', reports: [{
        id: 'historical-report', date, siteId: 'closed', siteName: '과거종료현장',
        teamId: 'team', teamName: '검증팀', workContent: '과거 작업',
        workers: [{ workerId: 'retired', name: '기존퇴사작업자', manDay: 1.5, unitPrice: 200000, payType: '일급제', teamId: 'team' }],
    }, {
        id: 'not-represented', date, siteId: 'closed', teamId: 'team',
        workers: [{ workerId: 'missing', name: '기존퇴사작업자', manDay: 1.0, unitPrice: 5000, teamId: 'team' }],
    }] }));
    (dailyReportService.replaceReports as jest.Mock).mockImplementation(async (session, reports) => ({
        ...session,
        version: 'v2',
        reports: [session.reports.find((report: { id: string }) => report.id === 'not-represented'), { ...reports[0], id: 'saved' }],
    }));
});

function mountBoard() {
    return render(<MemoryRouter initialEntries={['/?date=2026-09-01']}><FieldSchedulePlannerPage mode="daily-report" /></MemoryRouter>);
}

test('어제는 선택일이 아닌 오늘을 기준으로 이동하고 저장 전 취소하면 입력을 유지한다', async () => {
    jest.useFakeTimers();
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
        jest.setSystemTime(new Date(2027, 0, 1, 1));
        mountBoard();
        await screen.findByText('기존퇴사작업자');
        fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '저장 전 변경' } });
        const yesterday = screen.getByRole('button', { name: '어제' });
        fireEvent.click(yesterday);
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('보드입력 기준 날짜')).toHaveValue('2026-09-01');
        expect(screen.getByLabelText('작업내용')).toHaveValue('저장 전 변경');
        fireEvent.click(yesterday);
        await waitFor(() => expect(yesterday).toBeEnabled());
        expect(screen.getByLabelText('보드입력 기준 날짜')).toHaveValue('2026-12-31');
        expect(dailyReportService.openEditor).toHaveBeenLastCalledWith('2026-12-31');
    } finally {
        confirm.mockRestore();
        jest.useRealTimers();
    }
});

test('어제 조회가 늦거나 실패해도 이전 일보를 다른 날짜에 저장할 수 없고 재조회 후에만 저장한다', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 11, 20, 10));
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    const log = jest.spyOn(console, 'error').mockImplementation(() => {});
    try {
        mountBoard();
        await screen.findByText('기존퇴사작업자');
        fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '이전 날짜의 미저장 내용' } });
        let rejectRequest!: (reason: Error) => void;
        const delayed = new Promise<never>((_, reject) => { rejectRequest = reject; });
        (dailyReportService.openEditor as jest.Mock).mockReturnValueOnce(delayed);
        fireEvent.click(screen.getByRole('button', { name: '어제' }));
        await waitFor(() => expect(dailyReportService.openEditor).toHaveBeenCalledTimes(2));
        expect(dailyReportService.openEditor).toHaveBeenLastCalledWith('2026-12-19');
        const checkLocked = () => {
            expect(screen.queryByText('기존퇴사작업자')).not.toBeInTheDocument();
            for (const name of ['일보 저장', '임시저장']) {
                const button = screen.getByRole('button', { name });
                expect(button).toBeDisabled();
                fireEvent.click(button);
            }
            expect(dailyReportService.replaceReports).not.toHaveBeenCalled();
        };
        checkLocked();
        await act(async () => { rejectRequest(new Error('조회 실패')); });
        checkLocked();
        fireEvent.click(screen.getByRole('button', { name: '다시 조회' }));
        await screen.findByText('기존퇴사작업자');
        expect(screen.getByRole('button', { name: '저장됨' })).toBeDisabled();
        fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '재조회 후 새 내용' } });
        fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
        await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
        expect((dailyReportService.replaceReports as jest.Mock).mock.calls[0][0]).toMatchObject({ date: '2026-12-19', version: 'v1' });
    } finally {
        confirm.mockRestore();
        log.mockRestore();
        jest.useRealTimers();
    }
});

test('종료 현장의 퇴사자 일보를 수정 저장해도 신원·공수·과거 단가가 유지된다', async () => {
    mountBoard();
    expect(await screen.findByText('기존퇴사작업자')).toBeInTheDocument();
    expect(screen.getByText('과거종료현장')).toBeInTheDocument();
    expect(screen.getByText('신규진행현장')).toBeInTheDocument();
    expect(screen.queryByText('복원대상현장')).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '과거 작업 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [session, reports, ids] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(session).toMatchObject({ date: '2026-09-01', version: 'v1' });
    expect(ids).toEqual(['historical-report']);
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ siteId: 'closed', totalManDay: 1.5, totalAmount: 300000 });
    expect(reports[0].workers).toEqual([expect.objectContaining({ workerId: 'retired', name: '기존퇴사작업자', manDay: 1.5, unitPrice: 200000, payType: '일급제' })]);
});

test('연속 저장 시 직전 저장 결과만 교체하고 화면에 없는 기록은 보존한다', async () => {
    mountBoard();
    await screen.findByText('기존퇴사작업자');
    for (const value of ['편집1', '편집2']) {
        fireEvent.change(screen.getByLabelText('작업내용'), { target: { value } });
        fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
        await screen.findByRole('button', { name: '저장됨' });
    }
    expect(dailyReportService.openEditor).toHaveBeenCalledTimes(1);
    expect(dailyReportService.replaceReports).toHaveBeenNthCalledWith(
        2, expect.objectContaining({ version: 'v2' }), expect.any(Array), ['saved']
    );
});

test('지원팀의 0원 단가와 작업자별 메모는 현장 메모 수정으로 바뀌지 않는다', async () => {
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v1',
        reports: [{ id: 'old', date: day, siteId: 'closed', teamId: 'team', workContent: '공통',
            workers: [
                { workerId: 'unknown_support_support', role: '팀', name: '검증지원팀', teamId: 'support',
                    manDay: 2, unitPrice: 0, payType: '지원팀', workContent: '지원 작업' },
                { workerId: 'retired', role: '기공', name: '기존퇴사작업자', teamId: 'team',
                    manDay: 0.5, unitPrice: 160000, payType: '월급제', workContent: '개인 작업' },
            ] },
            { id: 'not-represented', date: day, siteId: 'closed', teamId: 'team', workers: [] }],
    });
    mountBoard();
    fireEvent.change(await screen.findByLabelText('작업내용'), { target: { value: '공통 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [, reports, ids] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(ids).toEqual(['old']);
    expect(reports[0]).toMatchObject({
        totalManDay: 2.5, totalAmount: 80000, workContent: '공통 수정',
        workers: [
            { workerId: 'retired', role: '기공', unitPrice: 160000, payType: '월급제', workContent: '개인 작업' },
            { workerId: 'unknown_support_support', unitPrice: 0, payType: '지원팀', workContent: '지원 작업' },
        ],
    });
});

test('삭제된 현장의 일보는 이름이 같은 현장으로 옮기지 않고 원본을 둔다', async () => {
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v1',
        reports: [
            { id: 'old', date: day, siteId: 'closed', teamId: 'team',
                workers: [{ workerId: 'retired', teamId: 'team', manDay: 1 }] },
            { id: 'not-represented', date: day, siteId: 'deleted', siteName: '과거종료현장', teamId: 'team',
                workers: [{ workerId: 'active', teamId: 'team', manDay: 1 }] },
        ],
    });
    mountBoard();
    fireEvent.change(await screen.findByLabelText('작업내용'), { target: { value: '내용 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [, reports, ids] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(ids).toEqual(['old']);
    expect(reports[0].workers).toHaveLength(1);
});

test('기존 주급제 작업자의 미지정 단가와 삭제된 팀의 원본을 보존한다', async () => {
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v1',
        reports: [
            { id: 'old', date: day, siteId: 'closed', teamId: 'team',
                workers: [{ workerId: 'retired', teamId: 'team', manDay: 1, payType: '주급제' }] },
            { id: 'not-represented', date: day, siteId: 'closed', teamId: 'deleted', teamName: '검증팀',
                workers: [{ workerId: 'active', teamId: 'team', manDay: 1 }] },
        ],
    });
    mountBoard();
    fireEvent.change(await screen.findByLabelText('작업내용'), { target: { value: '내용 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [, reports, ids] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(ids).toEqual(['old']);
    expect(reports[0].workers[0].unitPrice).toBeUndefined();
    expect(reports[0].workers[0].payType).toBe('주급제');
    expect(reports[0].totalAmount).toBe(0);
    expect(screen.getByLabelText('급여구분')).toHaveValue('주급제');
    fireEvent.click(screen.getByRole('button', { name: '보드보기' }));
    expect(screen.getByTitle(/기존퇴사작업자.*주급제/)).toBeInTheDocument();
});

test('같은 원본의 임시저장은 복원하지만 서버가 바뀐 뒤에는 덮어쓰지 않는다', async () => {
    const { unmount } = mountBoard();
    const input = await screen.findByLabelText('작업내용');
    fireEvent.change(input, { target: { value: '작성 중' } });
    fireEvent.click(screen.getByRole('button', { name: '임시저장' }));
    fireEvent.change(input, { target: { value: '두 번째 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '임시불러오기' }));
    expect(input).toHaveValue('작성 중');
    unmount();
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v2', reports: [{
            id: 'replacement', date: day, siteId: 'open', teamId: 'team', workContent: '새로운 작업',
            workers: [{ workerId: 'active', teamId: 'team', manDay: 1, unitPrice: 123000 }],
        }],
    });
    mountBoard();
    await screen.findByDisplayValue('새로운 작업');
    fireEvent.click(screen.getByRole('button', { name: '임시불러오기' }));
    expect(screen.getByLabelText('작업내용')).toHaveValue('새로운 작업');
    expect(screen.getByRole('button', { name: '저장됨' })).toBeDisabled();
});

test('등록된 협력사 팀 원본은 보드에 임의 ID를 붙여 표시하거나 저장하지 않는다', async () => {
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v1',
        reports: [
            { id: 'old', date: day, siteId: 'closed', teamId: 'team',
                workers: [{ workerId: 'retired', teamId: 'team', manDay: 1, unitPrice: 0 }] },
            { id: 'not-represented', date: day, siteId: 'closed', teamId: 'support',
                workers: [{ workerId: '', name: '검증지원팀', role: '팀', teamId: 'support', manDay: 2, unitPrice: 55000 }] },
        ],
    });
    mountBoard();
    fireEvent.change(await screen.findByLabelText('작업내용'), { target: { value: '내용 수정' } });
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [, reports, ids] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(ids).toEqual(['old']);
    expect(reports[0].workers).toHaveLength(1);
    expect(reports[0].workers[0].workerId).toBe('retired');
});

test('날짜 변경 시 이전 일보의 삭제 되돌리기를 현재 일자에 적용하지 않는다', async () => {
    mountBoard();
    await screen.findByText('기존퇴사작업자');
    fireEvent.click(screen.getByRole('button', { name: '삭제' }));
    expect(screen.getByRole('button', { name: '삭제 되돌리기' })).toBeInTheDocument();
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({ date: '2026-09-02', version: 'v2', reports: [] });
    const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(true);
    try {
        fireEvent.click(screen.getByRole('button', { name: '다음일' }));
        expect(confirm).toHaveBeenCalledTimes(1);
    } finally {
        confirm.mockRestore();
    }
    await waitFor(() => expect(dailyReportService.openEditor).toHaveBeenLastCalledWith('2026-09-02'));
    await waitFor(() => expect(screen.getByLabelText('보드입력 기준 날짜')).toBeEnabled());
    expect(screen.queryByRole('button', { name: '삭제 되돌리기' })).not.toBeInTheDocument();
});

test('일정 분석이 뒤늦게 끝나더라도 다른 날짜에 원본 행을 추가하지 않는다', async () => {
    let finish!: () => void;
    (dispatchService.getDispatchByDate as jest.Mock).mockImplementationOnce(() => new Promise(resolve => {
        finish = () => resolve({ assignments: [{ siteId: 'open', teamId: 'team', workerIds: ['active'] }] });
    }));
    mountBoard();
    await screen.findByText('기존퇴사작업자');
    fireEvent.click(screen.getByRole('button', { name: '일정 분석' }));
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({ date: '2026-09-02', version: 'v2', reports: [] });
    fireEvent.click(screen.getByRole('button', { name: '다음일' }));
    await waitFor(() => expect(dailyReportService.openEditor).toHaveBeenLastCalledWith('2026-09-02'));
    await waitFor(() => expect(screen.getByLabelText('보드입력 기준 날짜')).toBeEnabled());
    await act(async () => finish());
    expect(screen.queryByText('신규재직작업자')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '일보 저장' })).not.toBeInTheDocument();
});

test('일정 분석으로 같은 현장과 작업자가 다시 들어와도 저장된 공수와 단가를 덮어쓰지 않는다', async () => {
    const day = '2026-09-01';
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: day, version: 'v1',
        reports: [
            { id: 'old', date: day, siteId: 'open', teamId: 'team',
                workers: [{ workerId: 'active', teamId: 'team', manDay: 0.5, unitPrice: 120000, payType: '월급제' }] },
            { id: 'not-represented', date: day, siteId: 'closed', teamId: 'team', workers: [] },
        ],
    });
    (dispatchService.getDispatchByDate as jest.Mock).mockResolvedValueOnce({
        assignments: [{ siteId: 'open', teamId: 'team', workerIds: ['active'] }],
    });
    mountBoard();
    fireEvent.change(await screen.findByLabelText('작업내용'), { target: { value: '현장 메모' } });
    fireEvent.click(screen.getByRole('button', { name: '일정 분석' }));
    expect(await screen.findByText(/이미 보드에 배정된 작업자입니다/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '일보 저장' }));
    await waitFor(() => expect(dailyReportService.replaceReports).toHaveBeenCalledTimes(1));
    const [, reports] = (dailyReportService.replaceReports as jest.Mock).mock.calls[0];
    expect(reports[0]).toMatchObject({
        totalManDay: 0.5, totalAmount: 60000, workContent: '현장 메모',
        workers: [{ workerId: 'active', unitPrice: 120000, payType: '월급제' }],
    });
});

test('같은 현장의 동일 작업자를 합치면 원본 줄을 잃는 경우 저장하지 않는다', async () => {
    const worker = { workerId: 'retired', name: '기존퇴사작업자', teamId: 'team', manDay: 0.5 };
    (dailyReportService.openEditor as jest.Mock).mockResolvedValueOnce({
        date: '2026-09-01', version: 'v1',
        reports: [{ id: 'a', date: '2026-09-01', siteId: 'closed', teamId: 'team', workers: [worker, worker] }],
    });
    mountBoard();
    await screen.findByText(/같은 현장에 중복된/);
    fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '수정' } });
    expect(screen.getByRole('button', { name: '일보 저장' })).toBeDisabled();
    expect(dailyReportService.replaceReports).not.toHaveBeenCalled();
});

test('재개·복직을 즉시 신규 후보에 반영하면서 작성 중인 일보는 보존한다', async () => {
    mountBoard();
    await screen.findByText('기존퇴사작업자');
    fireEvent.change(screen.getByLabelText('작업내용'), { target: { value: '작성 중 메모' } });
    expect(screen.queryByText('복원대상현장')).not.toBeInTheDocument();
    act(() => notifyResourceStatusChange({ kind: 'site', id: 'restorable-site', status: 'active' }));
    expect(screen.getByText('복원대상현장')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '팀/작업자' }));
    expect(screen.getByText('신규재직작업자')).toBeInTheDocument();
    expect(screen.queryByText('복원대상작업자')).not.toBeInTheDocument();
    act(() => notifyResourceStatusChange({ kind: 'worker', id: 'restorable', status: '재직', isActive: true }));
    expect(screen.getByText('복원대상작업자')).toBeInTheDocument();
    expect(screen.getByLabelText('작업내용')).toHaveValue('작성 중 메모');
    expect(dailyReportService.openEditor).toHaveBeenCalledTimes(1);
    act(() => notifyResourceStatusChange({ kind: 'worker', id: 'restorable', status: '퇴사', isActive: false }));
    expect(screen.queryByText('복원대상작업자')).not.toBeInTheDocument();
    expect(screen.getByText('기존퇴사작업자')).toBeInTheDocument();
});
