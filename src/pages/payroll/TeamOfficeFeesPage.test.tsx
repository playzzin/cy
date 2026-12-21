import React from 'react';
import '@testing-library/jest-dom';
import { fireEvent, render, screen, within } from '@testing-library/react';
import TeamOfficeFeesPage from './TeamOfficeFeesPage';
import { useTeamSettlementAccess } from '../../hooks/useTeamSettlementAccess';
import { teamSettlementService } from '../../services/teamSettlementService';
import { loadSettlementTeams } from './loadSettlementTeams';

jest.mock('../../hooks/useTeamSettlementAccess', () => ({ useTeamSettlementAccess: jest.fn() }));
jest.mock('./loadSettlementTeams', () => ({ loadSettlementTeams: jest.fn() }));
jest.mock('../../services/teamSettlementService', () => ({ teamSettlementService: { getOfficeFees: jest.fn() } }));
jest.mock('../../components/common/YearMonthPicker', () => ({ YearMonthPicker: () => null }));

const query = teamSettlementService.getOfficeFees as jest.Mock;
const props = { yearMonth: '2026-12', onMonthChange: jest.fn(), onReturn: jest.fn() };
const draft = {
  teamId: 'alpha', teamName: '가상 1팀', status: 'draft',
  directManDay: 21.5, directRate: 5000, directAmount: 107500,
  contractManDay: 48, contractRate: 10000, contractAmount: 480000, adjustment: 0, total: 587500
};

beforeEach(() => {
  jest.clearAllMocks();
  (useTeamSettlementAccess as jest.Mock).mockReturnValue({ canWrite: true, loading: false });
  (loadSettlementTeams as jest.Mock).mockResolvedValue([]);
  query.mockResolvedValue([
    draft,
    { ...draft, teamId: 'beta', teamName: '가상 2팀', status: 'confirmed', adjustment: 1000, total: 588500 },
    { teamId: 'error', teamName: '가상 3팀', status: 'error' }
  ]);
});

test('공수와 단가, 조정 및 상태별 금액을 표시하고 조회 실패 팀은 합계에서 제외한다', async () => {
  render(<TeamOfficeFeesPage {...props} />);
  const table = await screen.findByRole('table', { name: '팀별 사무실비' });
  expect(screen.getByRole('alert')).toHaveTextContent('1개 팀');
  const row = within(table).getByRole('row', { name: /가상 1팀/ });
  expect(within(row).getByText('21.5공수 × 5,000원')).toBeInTheDocument();
  expect(within(row).getByText('48공수 × 10,000원')).toBeInTheDocument();
  expect(within(row).getByText('587,500원')).toBeInTheDocument();
  expect(within(table).getByText('1,176,000원')).toBeInTheDocument();
  fireEvent.change(screen.getByRole('combobox'), { target: { value: 'confirmed' } });
  expect(within(table).queryByText('가상 1팀')).not.toBeInTheDocument();
  expect(within(table).getAllByText('588,500원')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: '가상 2팀 정산 보기' }));
  expect(props.onReturn).toHaveBeenCalledWith('beta');
  fireEvent.change(screen.getByRole('searchbox'), { target: { value: '1팀' } });
  expect(screen.getByRole('status')).toHaveTextContent('조건에 맞는 팀이 없습니다');
  expect(query).toHaveBeenCalledTimes(1);
});

test('연말에 다음 달로 바꾸면 이전 합계가 사라지고 조회 실패 시 재시도할 수 있다', async () => {
  const { rerender } = render(<TeamOfficeFeesPage {...props} />);
  await screen.findByRole('table');
  fireEvent.click(screen.getByRole('button', { name: '다음 달' }));
  expect(props.onMonthChange).toHaveBeenCalledWith('2027-01');
  query.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([draft]);
  rerender(<TeamOfficeFeesPage {...props} yearMonth="2027-01" />);
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(await screen.findByRole('alert')).toHaveTextContent('불러오지 못했습니다');
  fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
  await screen.findByRole('table');
  expect(query).toHaveBeenLastCalledWith('2027-01', []);
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('권한 확인 전과 읽기 전용 계정은 직접 진입해도 전체 팀 자료를 조회하지 않는다', () => {
  (useTeamSettlementAccess as jest.Mock).mockReturnValue({ loading: true, canWrite: false });
  const { rerender } = render(<TeamOfficeFeesPage {...props} />);
  expect(screen.getByRole('status')).toHaveTextContent('권한');
  (useTeamSettlementAccess as jest.Mock).mockReturnValue({ loading: false, canWrite: false });
  rerender(<TeamOfficeFeesPage {...props} />);
  expect(screen.getByRole('alert')).toHaveTextContent('편집 권한');
  expect(loadSettlementTeams).not.toHaveBeenCalled();
  expect(query).not.toHaveBeenCalled();
});

test('0원 팀만 숨기고 확인이 필요한 팀은 목록에 남긴다', async () => {
  query.mockResolvedValueOnce([
    { ...draft, directManDay: 0, contractManDay: 0, directAmount: 0, contractAmount: 0, total: 0 },
    { teamId: 'error', teamName: '가상 3팀', status: 'error' }
  ]);
  render(<TeamOfficeFeesPage {...props} />);
  fireEvent.click(await screen.findByRole('checkbox', { name: '0원 팀 제외' }));
  expect(screen.queryByText('가상 1팀')).not.toBeInTheDocument();
  expect(screen.getByText('가상 3팀')).toBeInTheDocument();
  expect(screen.queryByText('0원')).not.toBeInTheDocument();
});
