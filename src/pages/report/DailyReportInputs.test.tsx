import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import { toastStore } from '../../utils/toast';
import { dailyReportService } from '../../services/dailyReportService';
import { dispatchService } from '../../services/dispatchService';
import { geminiService } from '../../services/geminiService';
import DailyReportGridInput from './DailyReportGridInput';
import DailyReportDragDropPage from './DailyReportDragDropPage';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'fixture-office' } }) }));
jest.mock('../../services/authService', () => ({ authService: { getCurrentUser: () => ({ uid: 'fixture-office' }) } }));
jest.mock('../../services/dispatchService', () => ({ dispatchService: { getDispatchByDate: jest.fn() } }));
jest.mock('../../services/geminiService', () => ({ geminiService: { analyzeKakaoText: jest.fn() } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { openEditor: jest.fn(), replaceReports: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [
    { id: 'worker_a', name: '검증작업자', teamId: 'team_a', unitPrice: 999, role: '작업자' },
    { id: 'worker_b', name: '이동작업자', teamId: 'partner_team', teamType: '지원팀', unitPrice: 70000, role: '반장' },
] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [
    { id: 'site_a', name: '검증현장', status: 'active', responsibleTeamId: 'team_a' },
] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [
    { id: 'team_a', name: '검증팀', type: '시공팀' },
    { id: 'partner_team', name: '등록협력팀', type: '지원팀', companyId: 'partner' },
] } }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [
    { id: 'builder', type: '시공사', name: '검증시공사' },
    { id: 'partner', type: '협력사', name: '검증협력사' },
    { id: 'partner2', type: '협력사', name: '소속팀없는회사' },
] } }));
jest.mock('@handsontable/react', () => ({ HotTable: require('react').forwardRef(({ data, afterChange }: any) => (
    <input aria-label="첫 줄 공수" value={data[0][1]}
        onChange={event => afterChange([[0, 1, data[0][1], event.target.value]], 'edit')} />
)) }));
jest.mock('handsontable/registry', () => ({ registerAllModules: jest.fn() }));
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));
jest.mock('../../components/common/SingleSelectPopover', () => () => null);

const session = (date: string) => ({
    date, version: 'v1', reports: [{
        id: 'shown', date, siteId: 'site_a', teamId: 'team_a',
        workers: [{ workerId: 'worker_a', name: '검증작업자', manDay: 1, unitPrice: 0, teamId: 'team_a', status: 'attendance' }],
    }, { id: 'hidden', date, siteId: 'site_a', teamId: 'team_a', workers: [] }],
});
const openEditor = dailyReportService.openEditor as jest.Mock;
const replaceReports = dailyReportService.replaceReports as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    toastStore.reset();
    window.localStorage.clear();
    jest.spyOn(window, 'alert').mockImplementation(() => {});
    openEditor.mockImplementation(async day => session(day));
    replaceReports.mockImplementation(async (source, reports) => ({
        ...source, version: 'v2', reports: [...reports.map((row: object) => ({ ...row, id: 'saved' })), ...source.reports.slice(1)],
    }));
});
afterEach(() => { jest.restoreAllMocks(); toastStore.reset(); });

describe.each<[string, React.ComponentType, string]>([
    ['장부', DailyReportGridInput, '전체 저장'],
    ['배차판', DailyReportDragDropPage, '저장'],
])('%s 일보 입력', (_, Input, label) => {
    const messages = () => Input === DailyReportGridInput
        ? toastStore.get().map(({ text }) => text)
        : (window.alert as jest.Mock).mock.calls.map(([message]) => message);
    const mount = () => {
        render(<MemoryRouter initialEntries={['/?date=2026-09-01']}><Input /></MemoryRouter>);
        return screen.getByRole('button', { name: label });
    };

    test('화면에 표시된 원본만 교체하고 밑줄이 있는 ID와 단가 0을 보존한다', async () => {
        const button = mount();
        expect(button).toBeDisabled();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(messages()).toEqual([expect.stringMatching(/저장 완료|저장되었습니다/)]));
        expect(window.alert).toHaveBeenCalledTimes(Input === DailyReportGridInput ? 0 : 1);
        expect(toastStore.get().map(item => item.kind)).toEqual(Input === DailyReportGridInput ? ['success'] : []);
        expect(openEditor).toHaveBeenCalledTimes(1);
        expect(replaceReports).toHaveBeenCalledWith(
            session(openEditor.mock.calls[0][0]),
            [expect.objectContaining({
                siteId: 'site_a', teamId: 'team_a',
                workers: [expect.objectContaining({ workerId: 'worker_a', unitPrice: 0 })],
            })],
            ['shown']
        );
    });

    test('미표시 일보와 날씨가 달라도 편집 원본의 날씨를 불러오고 변경한 날씨를 보낸다', async () => {
        openEditor.mockImplementationOnce(async day => {
            const value = session(day);
            Object.assign(value.reports[0], { weather: '흐림' });
            Object.assign(value.reports[1], { weather: '눈' });
            return value;
        });
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        const weather = screen.getByRole('combobox', { name: '일보 날씨' });
        expect(weather).toHaveValue('흐림');
        fireEvent.change(weather, { target: { value: '비' } });
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
        expect(replaceReports.mock.calls[0][1][0].weather).toBe('비');
    });

    test('읽기 전용 응답을 받은 후에는 저장이 차단된다', async () => {
        openEditor.mockImplementationOnce(async day => ({ ...session(day), version: '' }));
        const button = mount();
        await screen.findByText(/조회 전용 일보/);
        expect(button).toBeDisabled();
        fireEvent.click(button);
        expect(replaceReports).not.toHaveBeenCalled();
    });

    test('과거 소속과 급여 구분, 공수, 단가는 현재 인사 정보가 달라도 그대로 저장한다', async () => {
        openEditor.mockImplementationOnce(async day => {
            const value = session(day);
            Object.assign(value.reports[0].workers[0], {
                workerId: 'worker_b', name: '이동작업자', role: '기공', teamId: 'team_a',
                salaryModel: '월급제', payType: '월급제', manDay: 1.5, gongsu: 3, unitPrice: 45000,
            });
            return value;
        });
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
        expect(replaceReports.mock.calls[0][1][0]).toMatchObject({
            totalManDay: 1.5,
            workers: [{ workerId: 'worker_b', role: '기공', teamId: 'team_a', salaryModel: '월급제', manDay: 1.5, unitPrice: 45000 }],
        });
    });

    test('저장 중에는 다른 날짜를 로드하지 않고 두 번째 저장은 직전 버전과 원본만 교체한다', async () => {
        let finish!: () => void;
        replaceReports.mockImplementationOnce((source, reports) => new Promise(resolve => {
            finish = () => resolve({ ...source, version: 'v2', reports: [{ ...reports[0], id: 'saved' }, source.reports[1]] });
        }));
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        expect(screen.getByLabelText('일보작성 기준 날짜')).toBeDisabled();
        fireEvent.click(button);
        expect(replaceReports).toHaveBeenCalledTimes(1);
        await act(async () => finish());
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(2));
        expect(replaceReports).toHaveBeenLastCalledWith(expect.objectContaining({ version: 'v2' }), expect.any(Array), ['saved']);
        expect(openEditor).toHaveBeenCalledTimes(1);
    });

    test('원본에 단가가 없는 경우 0원이나 현재 인사 단가로 확정하지 않는다', async () => {
        openEditor.mockImplementationOnce(async day => {
            const value = session(day);
            Reflect.deleteProperty(value.reports[0].workers[0], 'unitPrice');
            return value;
        });
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
        expect(replaceReports.mock.calls[0][1][0].workers[0].unitPrice).toBeUndefined();
    });

    test('원본 팀이 사라진 문서는 남기고 다른 일보만 저장한다', async () => {
        openEditor.mockImplementationOnce(async day => {
            const value = session(day);
            value.reports[1].teamId = 'deleted';
            value.reports[1].workers = [{ ...value.reports[0].workers[0], workerId: 'worker_b', name: '이동작업자' }];
            return value;
        });
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
        expect(replaceReports.mock.calls[0][2]).toEqual(['shown']);
        expect(replaceReports.mock.calls[0][1][0].workers).toHaveLength(1);
    });

    test('날짜 전환 후 새 조회에 실패하면 직전 일자를 저장하지 않는다', async () => {
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        const error = new Error('가상 조회 실패');
        const loggedError = jest.spyOn(console, 'error').mockImplementation(() => {});
        openEditor.mockRejectedValueOnce(error);
        fireEvent.change(screen.getByLabelText('일보작성 기준 날짜'), { target: { value: '2030-01-02' } });
        expect(button).toBeDisabled();
        await screen.findByText(/불러오지 못했습니다/);
        expect(loggedError).toHaveBeenCalledWith(expect.any(String), error);
        expect(openEditor).toHaveBeenLastCalledWith('2030-01-02');
        expect(button).toBeDisabled();
        fireEvent.click(button);
        expect(replaceReports).not.toHaveBeenCalled();
    });

    test('팀 미확인 작업자가 있으면 전체 저장을 중단한다', async () => {
        openEditor.mockImplementationOnce(async day => {
            const value = session(day);
            value.reports[0].workers.push({ ...value.reports[0].workers[0], workerId: 'x', teamId: 'missing' });
            return value;
        });
        const button = mount();
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(messages()).toEqual([expect.stringMatching(/팀/)]));
        expect(window.alert).toHaveBeenCalledTimes(Input === DailyReportGridInput ? 0 : 1);
        expect(toastStore.get().map(item => item.kind)).toEqual(Input === DailyReportGridInput ? ['warning'] : []);
        expect(replaceReports).not.toHaveBeenCalled();
    });
});

test('장부에서 날씨만 변경해도 어제 이동을 취소할 수 있고 재조회 성공 전에는 저장할 수 없다', async () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2027, 0, 1, 10));
    try {
        const confirm = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
        jest.spyOn(console, 'error').mockImplementation(() => {});
        render(<MemoryRouter initialEntries={['/?date=2026-09-01']}><DailyReportGridInput /></MemoryRouter>);
        const button = screen.getByRole('button', { name: '전체 저장' });
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.change(screen.getByLabelText('일보 날씨'), { target: { value: '비' } });
        const yesterday = screen.getByRole('button', { name: '어제' });
        fireEvent.click(yesterday);
        expect(confirm).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('일보작성 기준 날짜')).toHaveValue('2026-09-01');
        expect(screen.getByLabelText('일보 날씨')).toHaveValue('비');
        openEditor.mockRejectedValueOnce(new Error('가상 조회 실패'));
        fireEvent.click(yesterday);
        const retry = await screen.findByRole('button', { name: '다시 조회' });
        expect(openEditor).toHaveBeenLastCalledWith('2026-12-31');
        expect(screen.queryByLabelText('첫 줄 공수')).not.toBeInTheDocument();
        expect(button).toBeDisabled();
        fireEvent.click(button);
        expect(replaceReports).not.toHaveBeenCalled();
        fireEvent.click(retry);
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
        expect(replaceReports.mock.calls[0][0]).toMatchObject({ date: '2026-12-31', version: 'v1' });
        expect(replaceReports.mock.calls[0][1][0].weather).not.toBe('비');
    } finally {
        jest.useRealTimers();
    }
});

test('장부에서 0공수를 직접 입력해도 1공수로 올리지 않는다', async () => {
    render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    fireEvent.change(await screen.findByLabelText('첫 줄 공수'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('button', { name: '전체 저장' }));
    await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
    expect(replaceReports.mock.calls[0][1][0]).toMatchObject({ totalManDay: 0, workers: [{ manDay: 0 }] });
});

test('장부의 일정 분석은 같은 현장에 있던 작업자 공수를 재추가하지 않는다', async () => {
    (dispatchService.getDispatchByDate as jest.Mock).mockResolvedValueOnce({
        assignments: [{ siteId: 'site_a', teamId: 'team_a', workerIds: ['worker_a', 'worker_b'] }],
    });
    render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    const button = screen.getByRole('button', { name: '전체 저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '일정 분석' }));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
    const workers = replaceReports.mock.calls[0][1].flatMap((row: any) => row.workers);
    expect(workers.map((item: any) => item.workerId)).toEqual(['worker_a', 'worker_b']);
    expect(workers[0].unitPrice).toBe(0);
});

test('장부 저장 충돌은 성공 안내나 자동 재시도 없이 한 번만 표시한다', async () => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    replaceReports.mockRejectedValueOnce(new Error('다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.'));
    render(<MemoryRouter initialEntries={['/?date=2026-09-01']}><DailyReportGridInput /></MemoryRouter>);
    const button = screen.getByRole('button', { name: '전체 저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(toastStore.get()).toMatchObject([
        { kind: 'error', text: expect.stringMatching(/다시 조회/), count: 1 },
    ]));
    expect(replaceReports).toHaveBeenCalledTimes(1);
    expect(window.alert).not.toHaveBeenCalled();
});

test('장부의 카톡 분석은 같은 현장에 있던 작업자를 제외하고 새 작업자만 추가한다', async () => {
    (geminiService.analyzeKakaoText as jest.Mock).mockResolvedValueOnce([{
        siteName: '검증현장', workers: [{ name: '검증작업자', manDay: 2 }, { name: '이동작업자', manDay: 0.5 }],
    }]);
    render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    const button = screen.getByRole('button', { name: '전체 저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '카톡 분석' }));
    fireEvent.change(screen.getByLabelText('카톡 텍스트'), { target: { value: '가상 일보' } });
    fireEvent.click(screen.getByRole('button', { name: '분석해서 입력' }));
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
    const workers = replaceReports.mock.calls[0][1].flatMap((row: any) => row.workers);
    expect(workers.map((item: any) => [item.workerId, item.manDay])).toEqual([['worker_a', 1], ['worker_b', 0.5]]);
});

test('장부에 조회만 한 원본은 이후 서버에서 삭제되어도 임시저장에서 되살리지 않는다', async () => {
    const { unmount } = render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    await screen.findByLabelText('첫 줄 공수');
    unmount();
    openEditor.mockImplementationOnce(async day => ({ date: day, version: 'v2', reports: [] }));
    render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    const button = screen.getByRole('button', { name: '전체 저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    expect(replaceReports).not.toHaveBeenCalled();
});

const teamSession = (date: string) => ({
    date, version: 'v1', reports: [{
        id: 'shown', date, siteId: 'site_a', teamId: 'partner_team',
        workers: [{ workerId: '', name: '등록협력팀', role: '팀', manDay: 2, unitPrice: 40000,
            teamId: 'partner_team', status: 'attendance' }],
    }],
});

test('등록된 협력사 팀은 기존 팀 단위 일보를 개인 식별자 생성 없이 다시 저장한다', async () => {
    openEditor.mockImplementationOnce(async day => teamSession(day));
    render(<DailyReportDragDropPage />);
    const button = screen.getByRole('button', { name: '저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(1));
    expect(replaceReports.mock.calls[0][1][0].workers[0]).toMatchObject({
        role: '팀', workerId: '', teamId: 'partner_team', manDay: 2, unitPrice: 40000,
    });
    expect(replaceReports.mock.calls[0][2]).toEqual(['shown']);
});

test('배차판 저장 중 수정한 내용을 성공으로 오인하지 않고 다시 저장한다', async () => {
    openEditor.mockImplementationOnce(async day => teamSession(day));
    let finish!: () => void;
    replaceReports.mockImplementationOnce((source, reports) => new Promise(resolve => {
        finish = () => resolve({ ...source, version: 'v2', reports: [{ ...reports[0], id: 'saved' }] });
    }));
    render(<DailyReportDragDropPage />);
    const button = screen.getByRole('button', { name: '저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '전체 펼치기' }));
    fireEvent.click(button);
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '2.5' } });
    await act(async () => finish());
    expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/다시 저장/));
    expect(screen.getByRole('spinbutton')).toHaveValue(2.5);
    fireEvent.click(button);
    await waitFor(() => expect(replaceReports).toHaveBeenCalledTimes(2));
    expect(replaceReports.mock.calls[1][1][0]).toMatchObject({ totalManDay: 2.5, totalAmount: 100000 });
    expect(replaceReports.mock.calls[1][2]).toEqual(['saved']);
});

test('지원팀 탭과 협력사 선택 목록 모두 등록된 팀만 드래그할 수 있다', async () => {
    render(<DailyReportDragDropPage />);
    fireEvent.click(await screen.findByRole('button', { name: '지원팀' }));
    expect(await screen.findByRole('button', { name: /등록협력팀/ })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /소속팀없는회사/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('배정 업체'), { target: { value: 'partner2' } });
    expect(screen.getByText(/등록된 협력사 팀이 없습니다/)).toBeInTheDocument();
    expect(replaceReports).not.toHaveBeenCalled();
});

test('개인 입력 장부는 작업자 ID가 없는 기존 팀 배정을 임의 작업자로 변환하지 않는다', async () => {
    openEditor.mockImplementationOnce(async day => teamSession(day));
    render(<MemoryRouter><DailyReportGridInput /></MemoryRouter>);
    const button = screen.getByRole('button', { name: '전체 저장' });
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.getByText(/장부에 표시할 수 없는 원본 일보 1건/)).toBeInTheDocument();
    fireEvent.click(button);
    expect(replaceReports).not.toHaveBeenCalled();
});

test('배차판에서 빈 일보 저장은 명시적인 삭제 확인이 필요하다', async () => {
    const confirm = jest.spyOn(window, 'confirm')
        .mockReturnValueOnce(true)  // 화면 배정 초기화
        .mockReturnValueOnce(false) // 일보 삭제 취소
        .mockReturnValueOnce(true);
    render(<DailyReportDragDropPage />);
    const button = screen.getByRole('button', { name: '저장' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '배정 초기화' }));
    fireEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(expect.stringMatching(/삭제/));
    expect(replaceReports).not.toHaveBeenCalled();
    fireEvent.click(button);
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/저장되었습니다/)));
    expect(replaceReports).toHaveBeenCalledWith(expect.objectContaining({ version: 'v1' }), [], ['shown']);
});
