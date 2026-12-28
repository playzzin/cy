import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MemoryRouter } from 'react-router-dom';
import FieldSchedulePlannerPage from './FieldSchedulePlannerPage';
import { dispatchService, DispatchAssignment } from '../../services/dispatchService';

jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'fixture-office', role: 'admin' } }) }));
jest.mock('../../hooks/useWorkerAccessScope', () => {
    const scope = { loading: false, mode: 'all', teamIds: [], teamNames: [], teamNameKeys: [] };
    return { useWorkerAccessScope: () => scope, workerAccessMatchesSchedule: () => true,
        workerAccessMatchesSite: () => true, workerAccessMatchesTeam: () => true, workerAccessMatchesWorker: () => true };
});
jest.mock('../../services/dispatchService', () => ({ dispatchService: { getDispatchByDate: jest.fn(), saveDispatch: jest.fn() } }));
jest.mock('../../services/fieldScheduleRequestService', () => ({
    fieldScheduleRequestService: { listByDate: async () => [] }, isOffDutyOnlyFieldScheduleRequest: () => false,
}));
jest.mock('../../services/scheduleConfirmationBoardService', () => ({ scheduleConfirmationBoardService: {} }));
jest.mock('../../services/geminiService', () => ({ geminiService: {} }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: {} }));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../services/vehicleService', () => ({ vehicleService: { getVehicles: async () => [] } }));
jest.mock('../../services/siteService', () => ({ siteService: { getSites: async () => [
    { id: 'a', name: '가상 부천', status: 'active' },
    { id: 'b', name: '가상 안산', status: 'active' },
] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [
    { id: 'crew', name: '가상 지원반', type: '지원팀', supportRate: 65000 },
    { id: 'unit', name: '가상 외부반', type: '지원팀', supportRate: 72000 },
] } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [
    { id: 'person', name: '지원 작업자', status: '재직', teamId: 'crew', teamName: '가상 지원반' },
] } }));

let saved: DispatchAssignment[];
const originalScroll = HTMLElement.prototype.scrollTo;
beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    HTMLElement.prototype.scrollTo = jest.fn();
    saved = [];
    (dispatchService.getDispatchByDate as jest.Mock).mockImplementation(async () => ({ assignments: saved }));
    (dispatchService.saveDispatch as jest.Mock).mockImplementation(async (_, assignments) => {
        saved = JSON.parse(JSON.stringify(assignments));
    });
});
afterEach(() => { HTMLElement.prototype.scrollTo = originalScroll; });

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const mount = () => render(<MemoryRouter initialEntries={['/?date=2026-12-28']}><FieldSchedulePlannerPage /></MemoryRouter>);
const card = (name: string) =>
    screen.getAllByRole('article').find(item => within(item).queryByRole('heading', { name }))!;
const add = () => click('추가하기');
const save = async () => {
    click('저장');
    await waitFor(() => expect(screen.getByRole('button', { name: '저장됨' })).toBeDisabled());
};

async function start() {
    const view = mount();
    await screen.findByText('아직 만든 일정이 없습니다.');
    fireEvent.click(within(card('가상 안산')).getByTitle('현장 등록'));
    fireEvent.click(within(card('가상 부천')).getByTitle('현장 등록'));
    click('지원팀');
    return view;
}

test('지원팀명으로 두 현장에 배정하여 저장하고 한 곳만 해제하면 다시 열어도 다른 현장은 유지된다', async () => {
    const view = await start();
    click('지원팀명으로 추가');
    add();
    expect(within(card('가상 부천')).getByText('가상 지원반')).toBeInTheDocument();
    fireEvent.click(card('가상 안산'));
    click('지원팀명으로 추가');
    click('선택 항목 추가하기');
    await save();
    for (const id of ['a', 'b']) {
        expect(saved.find(row => row.siteId === id)).toMatchObject({
            workerIds: [], supportTeamIds: ['crew'], supportTeams: [{ id: 'crew', manDay: 1 }],
        });
    }
    view.unmount();
    const { unmount } = mount();
    await screen.findByRole('heading', { name: '가상 부천' });
    click('보드보기');
    expect(screen.queryByRole('button', { name: /지원팀 배정 삭제/ })).not.toBeInTheDocument();
    for (const name of ['가상 부천', '가상 안산']) {
        expect(within(card(name)).getAllByText('가상 지원반')).toHaveLength(1);
    }
    click('편집보기');
    fireEvent.click(within(card('가상 부천')).getByTitle('지원팀 제거'));
    await save();
    unmount();
    mount();
    await screen.findByRole('heading', { name: '가상 부천' });
    expect(within(card('가상 부천')).queryByText('가상 지원반')).not.toBeInTheDocument();
    expect(within(card('가상 안산')).getByText('가상 지원반')).toBeInTheDocument();
});

test('지원팀을 + 버튼과 일괄 선택으로 다시 추가해도 같은 현장에 중복되지 않고 개별 작업자는 유지된다', async () => {
    const view = await start();
    fireEvent.click(screen.getByTitle('지원팀 추가'));
    fireEvent.click(screen.getByTitle('지원팀 추가'));
    fireEvent.click(card('가상 외부반'));
    click('지원팀명으로 추가');
    add();
    fireEvent.click(card('가상 안산'));
    fireEvent.click(screen.getByTitle('지원팀 추가'));
    click('지원 작업자');
    add();
    await save();
    expect(saved.find(row => row.siteId === 'a')?.supportTeams).toMatchObject([
        { id: 'unit', manDay: 1 }, { id: 'crew', manDay: 1 },
    ]);
    expect(saved.find(row => row.siteId === 'b')).toMatchObject({
        supportTeams: [{ id: 'unit', manDay: 1 }], workerIds: ['person'],
    });
    fireEvent.click(within(card('가상 외부반')).getByTitle('지원팀 추가'));
    expect(screen.getByRole('button', { name: '저장됨' })).toBeDisabled();
    view.unmount();
    mount();
    await screen.findByRole('heading', { name: '가상 안산' });
    expect(within(card('가상 안산')).getByText('지원 작업자')).toBeInTheDocument();
    click('지원팀');
    expect(screen.queryByRole('button', { name: '지원 작업자' })).not.toBeInTheDocument();
});

test('지원팀 목록이 없던 옛 일정은 팀 ID로 복원하고 목록이 있는 일정은 명시한 팀만 표시한다', async () => {
    const legacy = { teamId: 'crew', teamName: '가상 지원반', workerIds: [], vehicleIds: [] };
    saved = [
        { ...legacy, siteId: 'a', siteName: '가상 부천' },
        { ...legacy, siteId: 'b', siteName: '가상 안산', supportTeamIds: ['unit'] },
    ];
    mount();
    await screen.findByRole('heading', { name: '가상 부천' });
    expect(within(card('가상 부천')).getByText('가상 지원반')).toBeInTheDocument();
    expect(within(card('가상 안산')).getByText('가상 외부반')).toBeInTheDocument();
    expect(within(card('가상 안산')).queryByText('가상 지원반')).not.toBeInTheDocument();
});

test('모바일 보드에서 지원팀 삭제를 취소하거나 한 현장에서만 삭제한 뒤 저장·재조회한다', async () => {
    const originalWidth = window.innerWidth;
    const confirmRemoval = jest.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValueOnce(true);
    try {
        window.innerWidth = 384;
        const crew = { id: 'crew', name: '가상 지원반', color: '#16a34a', manDay: 1.5, unitPrice: 65000 };
        const archived = { id: 'old', name: '가상 이전 지원반', color: '#334155', manDay: 1, unitPrice: 72000 };
        saved = [
            { siteId: 'a', siteName: '가상 부천', workerIds: ['person'], vehicleIds: [], teamId: 'crew',
                supportTeamIds: ['crew', 'old'], supportTeams: [crew, archived] },
            { siteId: 'b', siteName: '가상 안산', workerIds: [], vehicleIds: [], teamId: 'crew',
                supportTeamIds: ['crew'], supportTeams: [crew] },
        ];
        const view = mount();
        await screen.findByRole('heading', { name: '가상 부천' });
        click('보드보기');
        const remove = within(card('가상 부천')).getByRole('button', { name: '가상 부천 가상 지원반 지원팀 배정 삭제' });
        expect(remove).toHaveAttribute('data-board-capture-ignore', 'true');
        expect(remove).toHaveAttribute('data-capture-exclude', 'true');
        fireEvent.click(remove);
        expect(confirmRemoval).toHaveBeenCalledWith(expect.stringMatching(/가상 부천.*가상 지원반/));
        expect(screen.getByRole('button', { name: '저장됨' })).toBeDisabled();
        expect(within(card('가상 부천')).getByText('가상 지원반')).toBeInTheDocument();
        fireEvent.click(remove);
        expect(within(card('가상 부천')).queryByText('가상 지원반')).not.toBeInTheDocument();
        expect(dispatchService.saveDispatch).not.toHaveBeenCalled();
        await save();
        expect(saved.find(row => row.siteId === 'a')).toMatchObject({
            workerIds: ['person'], supportTeamIds: ['old'], supportTeams: [archived],
        });
        expect(saved.find(row => row.siteId === 'b')).toMatchObject({
            supportTeamIds: ['crew'], supportTeams: [crew],
        });
        view.unmount();
        mount();
        await screen.findByRole('heading', { name: '가상 안산' });
        click('보드보기');
        expect(within(card('가상 부천')).queryByText('가상 지원반')).not.toBeInTheDocument();
        expect(within(card('가상 부천')).getByText('가상 이전 지원반')).toBeInTheDocument();
        expect(within(card('가상 안산')).getAllByText('가상 지원반')).toHaveLength(1);
    } finally {
        window.innerWidth = originalWidth;
        confirmRemoval.mockRestore();
    }
});
