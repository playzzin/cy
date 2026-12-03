import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Swal from 'sweetalert2';
import FreelancerPage from './FreelancerPage';
import { freelancerService } from '../../services/freelancerService';
import { teamSettlementService } from '../../services/teamSettlementService';

const mockRenderGrid = jest.fn();
let mockEditableGrid = false;
if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', { value: jest.requireActual('crypto').webcrypto });
const mockMaster = {
    loading: false, companies: [{ id: 'co', name: '청연 검증' }],
    teams: ['a', 'b', 'hidden'].map(id => ({ id, legacyId: 'legacy-' + id, name: id + '팀', companyId: 'co' })),
};
jest.mock('../../contexts/MasterDataContext', () => ({ useMasterData: () => mockMaster }));
jest.mock('../../services/freelancerService', () => ({ freelancerService: { getFreelancerYearlyData: jest.fn(), saveYearlyPayments: jest.fn() } }));
jest.mock('../../services/teamSettlementService', () => ({ teamSettlementService: {
    getTeamDisplayOrder: jest.fn(), saveTeamDisplayOrder: jest.fn(), resetTeamDisplayOrder: jest.fn(),
} }));
jest.mock('@handsontable/react', () => {
    const { forwardRef, useImperativeHandle } = jest.requireActual('react');
    return { HotTable: forwardRef((props: { data: Array<Record<string, unknown>> }, ref: unknown) => {
        mockRenderGrid(props);
        useImperativeHandle(ref, () => mockEditableGrid ? { hotInstance: {
            getSourceData: () => props.data,
            getSourceDataAtRow: (row: number) => ({ ...props.data[row] }),
            setSourceDataAtCell: (edits: Array<[number, string, unknown]>) => {
                edits.forEach(([row, field, value]) => { props.data[row][field] = value; });
            },
            setDataAtRowProp: (edits: Array<[number, string, unknown]>) => {
                edits.forEach(([row, field, value]) => { props.data[row][field] = value; });
            },
            countRows: () => props.data.length,
            toPhysicalRow: (row: number) => row,
            updateSettings: () => {},
        } } : null, [props]);
        return null;
    }) };
});
jest.mock('handsontable/registry', () => ({ registerAllModules: jest.fn() }));
jest.mock('sweetalert2', () => ({ fire: jest.fn() }));
let mockDragEnd: (event: { active: { id: string }; over: { id: string } }) => void;
jest.mock('@dnd-kit/core', () => ({
    ...jest.requireActual('@dnd-kit/core'),
    DndContext: ({ onDragEnd, children }: any) => { mockDragEnd = onDragEnd; return <>{children}</>; },
}));

const dataFor = (ids: string[]) => ({ freelancers: ids.map(id => ({ id: 'worker-' + id, name: '검증 ' + id, teamId: 'legacy-' + id, m01: 100 })) });
beforeEach(() => {
    mockEditableGrid = false;
    jest.resetAllMocks();
    localStorage.clear();
    (freelancerService.getFreelancerYearlyData as jest.Mock).mockResolvedValue(dataFor(['a', 'b']));
});

test.each([false, true])('원본 행의 신규 ID를 유지하고 저장을 요청한다 (신고 금액 입력=%s)', async withAmount => {
    mockEditableGrid = true;
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['a']);
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });

    const grid = mockRenderGrid.mock.calls.at(-1)?.[0];
    const row = grid.data.findIndex((item: { isEmpty?: boolean }) => item.isEmpty);
    grid.data[row].name = '신규 검증 작업자';
    act(() => grid.afterChange([[row, 'name', '', '신규 검증 작업자']], 'edit'));
    const draftId = grid.data[row].id;
    if (withAmount) {
        grid.data[row].m10 = 247_000;
        act(() => grid.afterChange([[row, 'm10', null, 247_000]], 'edit'));
    }
    fireEvent.click(screen.getByRole('button', { name: /변경 내용 저장하기/ }));

    await waitFor(() => expect(freelancerService.saveYearlyPayments).toHaveBeenCalledWith(expect.any(Number), [
        { row: expect.objectContaining({ id: draftId, name: '신규 검증 작업자', teamId: 'a', isNewFreelancer: true, ...(withAmount && { m10: 247_000 }) }),
            originalValues: new Map(withAmount ? [['m10', null]] : []) },
    ]));
    expect(draftId).toMatch(/^[a-f0-9]{32}$/);
});

test('빈 행에 금액만 입력하면 원본의 신규 행을 인식해 이름을 요청한다', async () => {
    mockEditableGrid = true;
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['a']);
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });
    const grid = mockRenderGrid.mock.calls.at(-1)?.[0];
    const row = grid.data.findIndex((item: { isEmpty?: boolean }) => item.isEmpty);
    grid.data[row].m10 = 123_000;
    act(() => grid.afterChange([[row, 'm10', null, 123_000]], 'edit'));
    fireEvent.click(screen.getByRole('button', { name: /변경 내용 저장하기/ }));
    expect(Swal.fire).toHaveBeenCalledWith('이름 확인', expect.any(String), 'warning');
    expect(freelancerService.saveYearlyPayments).not.toHaveBeenCalled();
});
const buttons = () => within(screen.getByRole('group', { name: '팀 선택' })).getAllByRole('button').map(button => button.textContent);

test('회사 공통 순서로 첫 팀을 선택하고 숨은 팀 위치와 선택된 신고 팀을 보존한 채 순서를 저장한다', async () => {
    let saved = ['b', 'hidden', 'a'];
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockImplementation(async () => saved);
    (teamSettlementService.saveTeamDisplayOrder as jest.Mock).mockImplementation(async (ids: string[]) => { saved = ids; });
    const view = render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'b팀' });
    expect(buttons()).toEqual(['b팀', 'a팀']);
    expect(screen.queryByRole('button', { name: '전체 팀' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '순서 변경' }));
    act(() => mockDragEnd({ active: { id: 'b' }, over: { id: 'a' } }));
    fireEvent.click(screen.getByRole('button', { name: 'a팀 순서 변경' }));
    expect(screen.getByRole('heading', { name: 'b팀' })).toBeInTheDocument();
    expect(teamSettlementService.saveTeamDisplayOrder).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '순서 변경 완료' }));
    await waitFor(() => expect(buttons()).toEqual(['a팀', 'b팀']));
    expect(saved).toEqual(['a', 'hidden', 'b']);
    expect(screen.getByRole('button', { name: 'b팀 선택' })).toHaveAttribute('aria-pressed', 'true');
    expect(freelancerService.saveYearlyPayments).not.toHaveBeenCalled();
    expect(Swal.fire).not.toHaveBeenCalled();
    expect(freelancerService.getFreelancerYearlyData).toHaveBeenCalledTimes(1);

    view.unmount();
    localStorage.clear();
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });
    expect(buttons()).toEqual(['a팀', 'b팀']);
});

test('연도를 바꾸면 남아 있는 선택을 유지하고 사라진 팀만 새 목록의 첫 팀으로 바꾼다', async () => {
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['b', 'a']);
    (freelancerService.getFreelancerYearlyData as jest.Mock)
        .mockResolvedValueOnce(dataFor(['a', 'b'])).mockResolvedValueOnce(dataFor(['a', 'b'])).mockResolvedValueOnce(dataFor(['b']));
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'b팀' });
    fireEvent.click(screen.getByRole('button', { name: 'a팀 선택' }));
    await screen.findByRole('heading', { name: 'a팀' });
    fireEvent.click(screen.getByRole('button', { name: '다음 연도' }));
    await waitFor(() => expect(freelancerService.getFreelancerYearlyData).toHaveBeenCalledTimes(2));
    expect(screen.getByRole('button', { name: 'a팀 선택' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: '다음 연도' }));
    await screen.findByRole('heading', { name: 'b팀' });
    expect(buttons()).toEqual(['b팀']);
});

test('공통 순서 조회가 실패해도 캐시 기준으로 신고 팀을 선택하고 조회할 수 있다', async () => {
    localStorage.setItem('team-settlement:team-order:v1', JSON.stringify(['b', 'a']));
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockRejectedValue(new Error('offline'));
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'b팀' });
    expect(screen.getByRole('alert')).toHaveTextContent('회사 공통 팀 순서');
    expect(screen.getByRole('button', { name: '순서 변경' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'a팀 선택' }));
    await screen.findByRole('heading', { name: 'a팀' });
});

test('월별 상태 문구를 표시하면서 지급명세 금액과 합계는 숫자로 유지한다', async () => {
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['a']);
    (freelancerService.getFreelancerYearlyData as jest.Mock).mockResolvedValue({
        freelancers: [{ id: 'worker-a', name: '검증 작업자', teamId: 'a',
            m10: 0, m10_statusLabel: '미신고', m11: 180_000, m11_statusLabel: '미신고', m12: 0, m12_statusLabel: '퇴사' }],
    });
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });
    const grid = mockRenderGrid.mock.calls.at(-1)?.[0];
    const workerIndex = grid.data.findIndex((row: { id?: string }) => row.id === 'worker-a');
    const worker = grid.data[workerIndex];

    const renderMonth = (prop: string) => {
        const cell = document.createElement('td');
        cell.className = 'htRight';
        const value = worker[prop];
        cell.textContent = value?.toLocaleString() ?? '';
        grid.afterRenderer(cell, workerIndex, 0, prop, value, {});
        return cell.textContent;
    };
    expect(renderMonth('m10')).toBe('미신고');
    expect(renderMonth('m11')).toBe((180_000).toLocaleString());
    expect(renderMonth('m12')).toBe('퇴사');
    expect(worker).toMatchObject({ m10: null, m11: 180_000, m12: null, total: 180_000 });
});

test('같은 행 번호의 작업자를 모두 배치하고 신고액 합계에 포함한다', async () => {
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['a']);
    (freelancerService.getFreelancerYearlyData as jest.Mock).mockResolvedValue({
        freelancers: [
            { id: 'one', name: '가 작업자', teamId: 'a', gridNo: 1, m11: 180_000, m12_statusLabel: '퇴사' },
            { id: 'two', name: '나 작업자', teamId: 'a', gridNo: 1, m11: 125_000 },
            { id: 'three', name: '다 작업자', teamId: 'a', gridNo: 1.5, m11: 90_000 },
        ],
    });
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });

    const { data } = mockRenderGrid.mock.calls.at(-1)?.[0];
    expect(data.slice(0, 3)).toMatchObject([
        { id: 'one', m11: 180_000, m12_statusLabel: '퇴사' },
        { id: 'two', m11: 125_000 },
        { id: 'three', m11: 90_000 },
    ]);
    expect(data.at(-1)).toMatchObject({ isFooter: true, m11: 395_000 });
});

test('이전 연도 응답이 늦게 도착해도 현재 표와 선택 팀의 저장 월을 유지한다', async () => {
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['a']);
    let resolvePrevious: (data: unknown) => void = () => {};
    const next = {
        freelancers: [{ teamId: 'a', id: 'current', name: '현재 연도 작업자', m11: 180_000 }],
        savedPayrollMonthsByTeam: { a: [11] },
    };
    (freelancerService.getFreelancerYearlyData as jest.Mock)
        .mockResolvedValueOnce(dataFor(['a']))
        .mockImplementationOnce(() => new Promise(resolve => { resolvePrevious = resolve; }))
        .mockResolvedValueOnce(next);
    render(<FreelancerPage />);
    await screen.findByRole('heading', { name: 'a팀' });

    fireEvent.click(screen.getByRole('button', { name: '이전 연도' }));
    await waitFor(() => expect(freelancerService.getFreelancerYearlyData).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole('button', { name: '이전 연도' }));
    const coverage = await screen.findByText(/통합급여 저장본 없음/);
    expect(coverage).toHaveTextContent('10월, 12월');

    await act(async () => resolvePrevious(dataFor(['b'])));
    expect(screen.getByRole('heading', { name: 'a팀' })).toBeInTheDocument();
    expect(screen.getByText(/통합급여 저장본 없음/)).toHaveTextContent('10월, 12월');
    expect(mockRenderGrid.mock.calls.at(-1)?.[0].data[0]).toMatchObject({ id: 'current', m11: 180_000 });
});
