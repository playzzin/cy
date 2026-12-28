import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { buildOrganization } from '../organizationModel';
import { organizationPreview } from '../organizationPreview';
import FlowView from './FlowView';
import { useFlowView } from './useFlowView';

const company = buildOrganization({
    companies: [{ id: 'demo', name: '검증 회사', code: 'CY', type: '시공사' }],
    teams: [
        { id: 'red', name: '가상 갑팀', type: '시공팀', companyId: 'demo', status: 'active' },
        { id: 'blue', name: '가상 을팀', type: '시공팀', companyId: 'demo', status: 'active' },
    ],
    workers: [
        { id: '1', name: '노출되면안됨', address: '경기 안산시 단원구 가상동 123-45', role: '기사', teamId: 'red' },
        { id: '2', name: '검수', address: '서울시 마포구', role: '기사', teamId: 'blue' },
    ],
    sites: [
        {
            id: '1',
            name: '가상 현장',
            code: 's1',
            address: '경기도 파주시',
            status: 'active',
            responsibleTeamId: 'red',
        },
        { id: '2', name: '검수 현장', code: 's2', address: '', status: 'completed', responsibleTeamId: 'red' },
    ],
})[0];

const props = {
    company,
    teamId: '',
    revision: 0,
    onTeamChange: jest.fn(),
    loading: false,
    siteError: '',
    refresh: jest.fn(),
    onOpenTeam: jest.fn(),
};

it('shows aggregate data only, resets a selected region when filtering teams, and pauses', () => {
    const { container, rerender } = render(<FlowView {...props} mode="workers" />);
    expect(container).not.toHaveTextContent(/노출되면안됨|123-45/);
    fireEvent.click(screen.getByRole('button', { name: /안산시/ }));
    expect(screen.getByRole('status')).toHaveTextContent('안산 내');
    fireEvent.change(screen.getByLabelText('지도에서 볼 팀'), { target: { value: 'blue' } });
    expect(props.onTeamChange).toHaveBeenCalledWith('blue');
    rerender(<FlowView {...props} teamId="blue" mode="workers" />);
    expect(screen.queryByRole('button', { name: /안산시/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /마포구/ })).toHaveTextContent('1명');
    fireEvent.click(screen.getByLabelText('흐름 일시정지'));
    expect(screen.getByLabelText('흐름 재생')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '팀 상세' }));
    expect(props.onOpenTeam).toHaveBeenCalled();
});
it('keeps the selected team on site entry, shows the chosen sites and reports missing addresses separately', () => {
    render(<FlowView {...props} teamId="red" mode="sites" />);
    expect(screen.getByLabelText('지도에서 볼 팀')).toHaveValue('red');
    fireEvent.click(screen.getByRole('button', { name: /파주시/ }));
    expect(within(screen.getByRole('status')).getByText('가상 현장')).toBeVisible();
    fireEvent.click(screen.getByText(/미표시 현장/));
    expect(screen.getByText(/검수 현장/)).toBeVisible();
    fireEvent.change(screen.getByLabelText('현장 진행 상태'), { target: { value: 'completed' } });
    expect(screen.queryByRole('button', { name: /파주시/ })).toBeNull();
    expect(screen.getByText('지도에 표시할 주소를 확인해 주세요.')).toBeVisible();
});
it('hides stale sites after a failed refresh and offers retry', () => {
    render(<FlowView {...props} siteError="조회 실패" mode="sites" />);
    expect(screen.getByText('조회 실패')).toBeVisible();
    expect(screen.queryByText('경기 파주시')).toBeNull();
    fireEvent.click(screen.getByText('다시 조회'));
    expect(props.refresh).toHaveBeenCalledTimes(1);
});

function Tour() {
    const tour = useFlowView();
    return <FlowView {...props} tour={tour} mode={tour.mode} />;
}

it('여러 납품 경로를 동시에 표시하고 수도권·지역 선택에 따라 차량 범위를 좁힌다', () => {
    render(<FlowView {...props} company={organizationPreview().groups[0]} mode="delivery" published />);
    const destinations = () => within(screen.getByLabelText('자재 납품 경로'));
    expect(destinations().getByText('부산 동구')).toBeVisible();
    expect(destinations().getByText('이천')).toBeVisible();
    expect(destinations().getByText('파주')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '수도권' }));
    expect(destinations().queryByText('부산 동구')).toBeNull();
    expect(destinations().getByText('연수구')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /파주시/ }));
    expect(screen.queryByLabelText('자재 납품 경로')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('안산 → 경기 파주시');
    fireEvent.click(screen.getByRole('button', { name: '지역 선택 해제' }));
    expect(destinations().getByText('파주')).toBeVisible();
});

it('자재 납품 지도에서만 납품을 재생하고 선택 자재와 현장 필터를 반영한다', () => {
    jest.useFakeTimers('modern');
    try {
        const { rerender } = render(<FlowView {...props} mode="workers" />);
        const cargo = () => screen.queryByRole('group', { name: '지도 위 자재 납품 예시' });
        expect(cargo()).toBeNull();
        rerender(<FlowView {...props} mode="sites" />);
        expect(cargo()).toBeNull();
        expect(screen.queryByLabelText('자재 납품 경로')).toBeNull();
        rerender(<FlowView {...props} mode="delivery" />);
        expect(cargo()).toHaveTextContent('상차');
        act(() => { jest.advanceTimersByTime(1500); });
        expect(cargo()).toHaveTextContent('운송 중');
        fireEvent.click(screen.getByLabelText('흐름 일시정지'));
        act(() => { jest.advanceTimersByTime(6000); });
        expect(cargo()).toHaveTextContent('정지');
        fireEvent.click(screen.getByLabelText('흐름 재생'));
        act(() => { jest.advanceTimersByTime(2300); });
        expect(cargo()).toHaveTextContent('하차');
        fireEvent.change(screen.getByLabelText('납품 예시 자재'), { target: { value: '2' } });
        expect(screen.getByRole('link', { name: '자재 규격 보기' })).toHaveAttribute('href', '/cheongyeon/materials?page=12');
        rerender(<FlowView {...props} mode="delivery" published />);
        expect(screen.getByRole('link', { name: '자재 규격 보기' })).toHaveAttribute('href', '/company/materials?page=12');
        fireEvent.change(screen.getByLabelText('현장 진행 상태'), { target: { value: 'completed' } });
        expect(cargo()).toBeNull();
    } finally {
        jest.useRealTimers();
    }
});

it('cycles through worker routes and delivery without changing history and resumes the remaining time after a pause', () => {
    jest.useFakeTimers('modern');
    try {
        render(<Tour />);
        const advance = (ms: number) => act(() => { jest.advanceTimersByTime(ms); });
        const automatic = screen.getByRole('button', { name: /지도 자동 전환/ });
        expect(automatic).toHaveAttribute('aria-pressed', 'true');
        expect(screen.getByText(/안산 집결/)).toBeVisible();
        advance(6000);
        fireEvent.click(screen.getByLabelText('흐름 일시정지'));
        advance(20000);
        expect(screen.getByText(/안산 집결/)).toBeVisible();
        fireEvent.click(screen.getByLabelText('흐름 재생'));
        advance(4100);
        expect(screen.getByText(/작업자 현장 출역/)).toBeVisible();
        expect(window.location.hash).toBe('');
        expect(screen.queryByLabelText('자재 납품 경로')).toBeNull();
        advance(2300);
        expect(screen.getByText('경기 파주시', { selector: '.af-route-caption b' })).toBeVisible();
        advance(7700);
        expect(screen.getByLabelText('자재 납품 경로')).toBeVisible();
        expect(window.location.hash).toBe('');
        advance(10000);
        expect(screen.queryByLabelText('자재 납품 경로')).toBeNull();
        expect(screen.getByText(/안산 집결/)).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: /마포구/ }));
        expect(automatic).toHaveAttribute('aria-pressed', 'false');
        advance(15000);
        expect(screen.getByRole('status')).toHaveTextContent('마포구');
        fireEvent.click(automatic);
        advance(10000);
        expect(screen.getByText(/작업자 현장 출역/)).toBeVisible();
        fireEvent.change(screen.getByLabelText('지도에서 볼 팀'), { target: { value: 'red' } });
        advance(15000);
        expect(screen.getByText(/작업자 현장 출역/)).toBeVisible();
        expect(automatic).toHaveAttribute('aria-pressed', 'false');
    } finally {
        jest.useRealTimers();
    }
});

it('highlights a route without selecting a region and gives control back on click', () => {
    jest.useFakeTimers('modern');
    try {
        render(<Tour />);
        act(() => { jest.advanceTimersByTime(2300); });
        expect(screen.getByText('서울 마포구', { selector: '.af-route-caption b' })).toBeVisible();
        const row = screen.getByRole('button', { name: /마포구/ });
        expect(row).toHaveAttribute('aria-pressed', 'false');
        expect(row).toHaveClass('is-touring');
        fireEvent.click(row);
        expect(row).not.toHaveClass('is-touring');
        expect(screen.getByRole('status')).toHaveTextContent('마포구');
        act(() => { jest.advanceTimersByTime(12000); });
        expect(screen.getByRole('status')).toHaveTextContent('마포구');
    } finally {
        jest.useRealTimers();
    }
});

it('honors explicit map links and reduced motion instead of automatically changing scenes', () => {
    const media = window.matchMedia;
    try {
        window.history.replaceState(null, '', '#flow-sites');
        const { unmount } = render(<Tour />);
        expect(screen.getByText(/작업자 현장 출역/)).toBeVisible();
        expect(screen.getByLabelText(/지도 자동 전환/)).toHaveAttribute('aria-pressed', 'false');
        unmount();
        window.history.replaceState(null, '', '/');
        window.matchMedia = jest.fn().mockReturnValue({ matches: true });
        render(<Tour />);
        expect(screen.getByLabelText('흐름 재생')).toBeVisible();
        expect(screen.getByLabelText(/지도 자동 전환/)).toHaveAttribute('aria-pressed', 'false');
    } finally {
        window.matchMedia = media;
        window.history.replaceState(null, '', '/');
    }
});
