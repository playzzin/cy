import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { buildOrganization } from '../organizationModel';
import FlowView from './FlowView';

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
