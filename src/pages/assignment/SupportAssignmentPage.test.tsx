import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import '@testing-library/jest-dom';
import SupportAssignmentPage from './SupportAssignmentPage';
import { dailyReportService } from '../../services/dailyReportService';

jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: async () => [
    { id: 'worker', name: '검증작업자', teamId: 'source-team' },
] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: async () => [
    { id: 'source-team', name: '원본팀' }, { id: 'target-team', name: '대상팀' },
] } }));
jest.mock('../../services/dailyReportService', () => ({ dailyReportService: {
    getAllReports: jest.fn(), moveWorkerBetweenReports: jest.fn(),
    removeWorkerFromReport: jest.fn(), addWorkerToReport: jest.fn(),
} }));

// 카드 클릭으로 실제 드래그 데이터와 함께 대상 팀에 드롭한다.
jest.mock('@dnd-kit/core', () => {
    let drop: (event: unknown) => void;
    return {
        DndContext: ({ children, onDragEnd }: { children: React.ReactNode; onDragEnd: typeof drop }) => {
            drop = onDragEnd;
            return children;
        },
        useDraggable: ({ id, data }: { id: string; data: object }) => ({
            attributes: { role: 'button', id },
            listeners: { onClick: () => drop({ active: { id, data: { current: data } }, over: { id: 'target-team' } }) },
        }),
        useDroppable: () => ({}),
        useSensor: jest.fn(), useSensors: jest.fn(), DragOverlay: () => null,
    };
});

const date = new Date().toISOString().slice(0, 10);
const row = { workerId: 'worker', name: '검증작업자', manDay: 0.5, unitPrice: 100000 };
const source = { id: 'source', date, teamId: 'source-team', teamName: '원본팀', siteId: 'site-a', workers: [row] };
const target = { id: 'target', date, teamId: 'target-team', teamName: '대상팀', siteId: 'site-b', workers: [] };
const getReports = dailyReportService.getAllReports as jest.Mock;
const move = dailyReportService.moveWorkerBetweenReports as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    jest.spyOn(window, 'alert').mockImplementation(() => undefined);
});

afterEach(() => {
    jest.restoreAllMocks();
    expect(dailyReportService.removeWorkerFromReport).not.toHaveBeenCalled();
    expect(dailyReportService.addWorkerToReport).not.toHaveBeenCalled();
});

async function mount(reports: object[]) {
    getReports.mockResolvedValue(reports);
    render(<SupportAssignmentPage />);
    return screen.findByRole('button', { name: /0.5공수/ });
}

test('동일 작업자의 두 번째 행을 옮길 때 조회한 양쪽 원본과 행 번호를 한 번에 전송한다', async () => {
    const original = { ...source, workers: [{ ...row, manDay: 1 }, row] };
    let finish!: () => void;
    move.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const card = await mount([original, target, { ...target, id: 'another-day', date: '2000-01-01' }]);
    expect(card.id).not.toBe(screen.getByRole('button', { name: /1공수/ }).id);
    fireEvent.click(card);
    expect(move).toHaveBeenCalledWith(original, target, row.workerId, 1);
    expect(move.mock.calls[0][0]).toBe(original);
    expect(move.mock.calls[0][1]).toBe(target);
    expect(screen.getByRole('combobox')).toBeDisabled();
    fireEvent.click(card);
    expect(move).toHaveBeenCalledTimes(1);
    expect(getReports).toHaveBeenCalledTimes(1);
    await act(async () => finish());
    await waitFor(() => expect(screen.getByRole('combobox')).toBeEnabled());
    expect(getReports).toHaveBeenCalledTimes(2);
});

test.each([
    { scenario: '대상 일보 없음', reports: [source], message: /일보가 없습니다/ },
    { scenario: '대상 현장이 여러 곳', reports: [source, target, { ...target, id: 'other', siteId: 'site-c' }], message: /여러 건/ },
    { scenario: '대상에 같은 작업자가 있음', reports: [source, { ...target, workers: [{ ...row, manDay: 1 }] }], message: /같은 작업자/ },
    { scenario: '개인 ID 없는 팀 배정', reports: [{ ...source, workers: [{ ...row, role: '팀', workerId: '' }] }, target], message: /팀 단위/ },
    { scenario: '기존 지원팀 배정', reports: [{ ...source, workers: [{ ...row, workerId: 'unknown_support_team' }] }, target], message: /팀 단위/ },
])('$scenario 상태에서는 이동하지 않고 확인할 내용을 알린다', async ({ reports, message }) => {
    fireEvent.click(await mount(reports));
    expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(message));
    expect(window.confirm).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
});

test('이동할 공수와 양쪽 현장을 확인하고 취소하면 원본은 바뀌지 않는다', async () => {
    jest.mocked(window.confirm).mockReturnValueOnce(false);
    fireEvent.click(await mount([source, target]));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringMatching(/0.5공수[\s\S]*site-a.*site-b/));
    expect(move).not.toHaveBeenCalled();
    expect(getReports).toHaveBeenCalledTimes(1);
});

test('이동 후 조회만 실패하면 완료 사실을 알리고 이전 카드로 이동을 반복하지 못하게 한다', async () => {
    const error = new Error('가상 재조회 실패');
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const card = await mount([source, target]);
    getReports.mockRejectedValueOnce(error);
    fireEvent.click(card);
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/이동은 완료/)));
    expect(logged).toHaveBeenCalledWith(expect.any(String), error);
    expect(move).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(row.name)).not.toBeInTheDocument();
});

test('이동 충돌 시 원본 확인을 안내하며 분리 저장을 재시도하지 않는다', async () => {
    const error = new Error('가상 변경 충돌');
    const logged = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    move.mockRejectedValueOnce(error);
    fireEvent.click(await mount([source, target]));
    await waitFor(() => expect(window.alert).toHaveBeenCalledWith(expect.stringMatching(/원본/)));
    expect(logged).toHaveBeenCalledWith(expect.any(String), error);
    expect(move).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('combobox')).toBeEnabled();
});
