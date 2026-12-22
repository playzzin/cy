import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import Swal from 'sweetalert2';
import { OfficeTeamSettlementManagementPage } from './OfficeTeamSettlementManagementPage';
import { officeService } from '../../services/officeService';
import { teamSettlementService } from '../../services/teamSettlementService';
import { teamService, type Team } from '../../services/teamService';
import type { TeamSettlementDocument } from '../../types/teamSettlement';
import { toast } from '../../utils/swal';

jest.mock('sweetalert2', () => ({ fire: jest.fn(), showValidationMessage: jest.fn() }));
jest.mock('../../utils/swal', () => ({ toast: { success: jest.fn(), error: jest.fn() } }));
jest.mock('../../components/common/YearMonthPicker', () => ({
  YearMonthPicker: ({ value, onChange }: { value: string; onChange: (value: string) => void }) =>
    <input aria-label="조회월" value={value} onChange={event => onChange(event.target.value)} />
}));
jest.mock('../../services/companyService', () => ({ companyService: { getCompanies: async () => [] } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: jest.fn() } }));
jest.mock('../../utils/cheongyeonTeams', () => ({ buildCheongyeonEngTeams: (teams: unknown) => teams }));
jest.mock('../../services/officeService', () => ({ officeService: {
  getAllTransactions: jest.fn(), getTeamSettlementConfigs: jest.fn(), recordTeamTransaction: jest.fn(),
  setTransaction: jest.fn(), saveTeamReservePolicy: jest.fn()
} }));
jest.mock('../../services/teamSettlementService', () => ({ teamSettlementService: {
  getTeamSettlement: jest.fn(), saveAndConfirmTeamSettlement: jest.fn()
} }));

const settlement = (yearMonth: string, deposit = 980000): TeamSettlementDocument => ({
  yearMonth, teamId: 'test', teamName: '가상팀', confirmedAt: null, updatedAt: '2026-01-01T00:00:00.000Z',
  sales: [], purchases: [], additions: [], summary: { prevCarryover: 0, deposit },
  deductions: yearMonth === '2026-01' ? [
    { id: 'debt', source: 'manual', origin: 'manual', category: '가상 공제', amount: 1180000 }
  ] : []
});
const openPage = (month = '2026-02') => render(
  <MemoryRouter initialEntries={['/?yearMonth=' + month]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <OfficeTeamSettlementManagementPage />
  </MemoryRouter>
);
const selectMonth = (month: string) => fireEvent.change(screen.getByLabelText('조회월'), { target: { value: month } });
const reserve = {
  id: 'office_team_settlement_reserve_2026-02__test',
  data: JSON.stringify({ teamId: 'test', yearMonth: '2026-02', reserveTarget: 120000 })
};
const saved = (doc: TeamSettlementDocument) => ({
  id: 'team_settlement_' + doc.yearMonth + '__' + doc.teamId,
  data: JSON.stringify(doc)
});
const receipt = (yearMonth: string, amount: number) => ({
  id: 'receipt-' + yearMonth, date: '2026-04-11', type: 'income', category: 'TEAM_DEBT_COLLECTION',
  relatedTeamId: 'test', relatedYearMonth: yearMonth, amount, description: '가상 입금', createdAt: '', updatedAt: ''
} as const);

beforeEach(() => {
  jest.mocked(teamService.getTeams).mockResolvedValue([{ id: 'test', name: '가상팀' }] as Team[]);
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([]);
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([reserve]);
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth }) => settlement(yearMonth));
  jest.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

const sameNameTeams = () => {
  jest.mocked(teamService.getTeams).mockResolvedValue([
    { id: 'test', name: '가상팀' }, { id: 'other', legacyId: 'prior', name: '가상팀' },
    { id: 'unique', name: '단독팀' }
  ] as Team[]);
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth, teamId }) =>
    ({ ...settlement(yearMonth), teamId }));
};

test('동명 팀의 현재·이전 ID 입금과 유일한 구형 팀명 입금은 각 팀에 한 번씩 반영한다', async () => {
  sameNameTeams();
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([
    receipt('2026-01', 10000), { ...receipt('2026-01', 20000), relatedTeamId: 'prior' },
    { ...receipt('2026-01', 30000), relatedTeamId: '단독팀' }
  ]);
  openPage('2026-01');
  await screen.findByText('단독팀');
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  for (const amount of ['10,000', '20,000', '30,000']) expect(screen.getByText('입금 ' + amount)).toBeVisible();
});

test('동명 팀의 팀명만 있는 거래는 해당 팀만 합계와 입출금 대상에서 보류한다', async () => {
  sameNameTeams();
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([{ ...receipt('2026-01', 10000), relatedTeamId: '가상팀' }]);
  openPage('2026-01');
  expect(await screen.findByRole('alert')).toHaveTextContent(/가상팀 \(test\).*가상팀 \(other\).*거래를 보류/);
  expect(screen.getByText('단독팀')).toBeVisible();
  expect(screen.getByRole('button', { name: '입금' })).toBeEnabled();
  expect(screen.queryByText('입금 10,000')).not.toBeInTheDocument();
});

test('입금 직전 다른 동명 팀의 모호한 거래가 추가되면 한 팀만 재조회해도 등록을 중단한다', async () => {
  sameNameTeams();
  openPage('2026-01');
  const buttons = await screen.findAllByRole('button', { name: '입금' });
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([{ ...receipt('2026-01', 10000), relatedTeamId: '가상팀' }]);
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-01-10', amount: 5000 } } as never);
  fireEvent.click(buttons[0]);
  expect(await screen.findByRole('alert')).toHaveTextContent('거래를 보류');
  expect(officeService.recordTeamTransaction).not.toHaveBeenCalled();
});

test('전월 미수와 목표 유보금을 모두 차감한 금액을 표시한다', async () => {
  openPage();
  expect(await screen.findByText(/전월 누적 마이너스 200,000/)).toBeVisible();
  expect(screen.getAllByText('660,000').length).toBeGreaterThan(0);
  expect(screen.getByRole('button', { name: '지급' })).toBeEnabled();
});

test('이름이 같아도 다른 팀 ID의 전월 미수를 이월하지 않는다', async () => {
  const other = { ...settlement('2026-01', 380000), teamId: 'other', confirmedAt: '2026-01-25T00:00:00.000Z' };
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([reserve, saved(other)]);
  openPage();
  await screen.findByText('가상팀');
  expect(screen.getByText(/전월 누적 마이너스 200,000/)).toBeVisible();
  expect(screen.getAllByText('660,000').length).toBeGreaterThan(0);
});

test('전월 미확정 정산에서도 현재 조회와 같은 최신 원천을 사용하고 기존 저장본은 수정하지 않는다', async () => {
  const stale = settlement('2026-01', 1180000);
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([reserve, saved(stale)]);
  openPage();
  await screen.findByText('가상팀');
  expect(teamSettlementService.getTeamSettlement).toHaveBeenCalledWith(expect.objectContaining({
    yearMonth: '2026-01', refreshDraft: true
  }));
  expect(screen.getByText(/전월 누적 마이너스 200,000/)).toBeVisible();
  expect(screen.getAllByText('660,000').length).toBeGreaterThan(0);
  expect(teamSettlementService.saveAndConfirmTeamSettlement).not.toHaveBeenCalled();
});

test('전년도 확정본의 구형 지원 원본과 정산 행을 중복 차감하지 않고 유보부터 차감한다', async () => {
  const confirmedAt = '2025-12-27T00:00:00.000Z';
  const prior = { ...settlement('2025-11', 120000), confirmedAt };
  const support = { source: 'auto', kind: '지원', siteName: '가상 현장', manDay: 1, amount: 200000 } as const;
  const december: TeamSettlementDocument = { ...settlement('2025-12', 0), confirmedAt, purchases: [
    { ...support, origin: 'support_incoming', id: 'original' },
    { ...support, origin: 'support_fee_incoming', id: 'fee' }
  ] };
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([saved(prior), saved(december), {
    id: 'office_team_settlement_reserve_2025-11__test',
    data: JSON.stringify({ teamId: 'test', yearMonth: '2025-11', reserveTarget: 120000 })
  }]);
  openPage('2026-01');
  await screen.findByText('가상팀');
  expect(screen.getByText(/전월 누적 마이너스 80,000 \/ 전월 유보 0/)).toBeVisible();
  expect(screen.getAllByText('280,000').length).toBeGreaterThan(0);
  expect(teamSettlementService.getTeamSettlement).toHaveBeenCalledTimes(1);
});

test('지급 잔액이 같아도 순액과 유보금이 바뀌면 이전 검토로 지급하지 않는다', async () => {
  openPage();
  const payout = await screen.findByRole('button', { name: '지급' });
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([{
    ...reserve, data: JSON.stringify({ teamId: 'test', yearMonth: '2026-02', reserveTarget: 160000 })
  }]);
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth }) =>
    settlement(yearMonth, yearMonth === '2026-02' ? 1020000 : 980000));
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-02-10', amount: 660000 } } as never);
  fireEvent.click(payout);
  await screen.findByText('+1,020,000');
  expect(officeService.recordTeamTransaction).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalled();
  expect(screen.getAllByText('660,000').length).toBeGreaterThan(0);
});

test.each([
  { laterDebt: 0, receiptAmount: 200000, amount: 200000, allowed: false },
  { laterDebt: 0, receiptAmount: 150000, amount: 50000, allowed: true },
  { laterDebt: 100000, receiptAmount: 100000, amount: 200000, allowed: true }
])('후속 입금 $receiptAmount 원과 신규 미수 $laterDebt 원이 있을 때 과거 월 입금 $amount 원 허용 여부는 $allowed', async ({
  laterDebt, receiptAmount, amount, allowed
}) => {
  const february = { ...settlement('2026-02', 0), confirmedAt: '2026-02-25T00:00:00.000Z',
    deductions: settlement('2026-01').deductions.map(line => ({ ...line, amount: laterDebt })) };
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([receipt('2026-02', receiptAmount)]);
  jest.mocked(officeService.getTeamSettlementConfigs).mockImplementation(async month =>
    month >= '2026-02' ? [saved(february)] : []);
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-03-10', amount } } as never);
  openPage('2026-01');
  fireEvent.click(await screen.findByRole('button', { name: '입금' }));
  await waitFor(() => expect(officeService.getAllTransactions).toHaveBeenCalledTimes(3));
  const expectedReceipt = expect.objectContaining({
    mode: 'collection', amount, recorded: receiptAmount, outstanding: 200000,
    configChecks: expect.arrayContaining([saved(february)])
  });
  expect(jest.mocked(officeService.recordTeamTransaction).mock.calls).toEqual(allowed ? [[expectedReceipt]] : []);
  expect(jest.mocked(toast.error).mock.calls).toEqual(allowed ? [] : [[expect.stringContaining('입금')]]);
});

test('전월 조회 실패 시 잔액과 등록·확정 버튼을 숨기고 재조회할 수 있다', async () => {
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth }) => {
    if (yearMonth === '2026-01') throw new Error('history unavailable');
    return settlement(yearMonth);
  });
  openPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('2026-01');
  expect(screen.queryByText('남은 지급')).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^(지급|입금|확정)$/ })).not.toBeInTheDocument();
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth }) => settlement(yearMonth));
  fireEvent.click(screen.getByRole('button', { name: '새로고침' }));
  expect(await screen.findByRole('button', { name: '지급' })).toBeEnabled();
});

test('다른 월로 이동하면 직전 금액을 즉시 숨기고 늦게 도착한 요청을 무시한다', async () => {
  openPage();
  await screen.findByText('가상팀');
  let release!: (doc: TeamSettlementDocument) => void;
  const slow = new Promise<TeamSettlementDocument>(resolve => { release = resolve; });
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementationOnce(() => slow);
  selectMonth('2026-03');
  expect(screen.queryByText('가상팀')).not.toBeInTheDocument();
  await waitFor(() => expect(teamSettlementService.getTeamSettlement).toHaveBeenCalledWith(
    expect.objectContaining({ yearMonth: '2026-03' })
  ));
  selectMonth('2026-02');
  await screen.findByText('가상팀');
  await act(async () => { release(settlement('2026-03', 5500000)); await slow; });
  expect(screen.queryByText('+5,500,000')).not.toBeInTheDocument();
  expect(screen.getAllByText('660,000').length).toBeGreaterThan(0);
});

test('저장 전에 지급 잔액이 달라지면 예전 화면의 금액은 기록하지 않는다', async () => {
  openPage();
  const payout = await screen.findByRole('button', { name: '지급' });
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([{
    id: 'legacy', date: '2026-02-09', type: 'expense', category: 'TEAM_SETTLEMENT_PAYOUT', relatedTeamId: 'test',
    amount: 150000, description: '가상 지급', createdAt: '', updatedAt: ''
  }]);
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-02-10', amount: 660000 } } as never);
  fireEvent.click(payout);
  await waitFor(() => expect(toast.error).toHaveBeenCalled());
  expect(officeService.recordTeamTransaction).not.toHaveBeenCalled();
  expect(officeService.setTransaction).not.toHaveBeenCalled();
  expect(screen.getAllByText('510,000').length).toBeGreaterThan(0);
});

test('유보금 입력 오류를 0원으로 저장하지 않고 명시적으로 입력한 0원은 허용한다', async () => {
  openPage();
  jest.mocked(Swal.fire).mockResolvedValueOnce({ isConfirmed: false } as never);
  fireEvent.click(await screen.findByRole('button', { name: '120,000' }));
  const options = jest.mocked(Swal.fire).mock.calls[0][0] as unknown as { preConfirm: () => unknown };
  const input = document.createElement('input');
  input.id = 'office-team-reserve-target';
  document.body.appendChild(input);
  try {
    input.value = '잘못된 값';
    expect(options.preConfirm()).toBe(false);
    expect(Swal.showValidationMessage).toHaveBeenCalled();
    input.value = '0';
    expect(options.preConfirm()).toEqual({ reserveTarget: 0 });
  } finally {
    input.remove();
  }
});

test('유보금 데이터가 손상된 경우 0원으로 간주하지 않는다', async () => {
  jest.mocked(officeService.getTeamSettlementConfigs).mockResolvedValue([{ ...reserve, data: 'invalid' }]);
  openPage();
  expect(await screen.findByRole('alert')).toHaveTextContent('유보금');
  expect(screen.queryByText('남은 지급')).not.toBeInTheDocument();
});

test('등록창이 열린 동안 월이 변경되면 이전 지급 요청을 중단한다', async () => {
  let release!: () => void;
  const modal = new Promise<never>(resolve => {
    release = () => resolve({ isConfirmed: true, value: { date: '2026-02-10', amount: 660000 } } as never);
  });
  jest.mocked(Swal.fire).mockReturnValueOnce(modal);
  openPage();
  fireEvent.click(await screen.findByRole('button', { name: '지급' }));
  selectMonth('2026-01');
  await screen.findByText('-200,000');
  await act(async () => { release(); await modal; });
  expect(officeService.recordTeamTransaction).not.toHaveBeenCalled();
  expect(screen.getByRole('button', { name: '입금' })).toBeEnabled();
});

test('이전 월의 입금창을 연 뒤 다른 월에서 같은 미수를 부분 입금하면 재조회를 요구한다', async () => {
  jest.mocked(teamSettlementService.getTeamSettlement).mockImplementation(async ({ yearMonth }) =>
    settlement(yearMonth, yearMonth === '2026-01' ? 980000 : 0));
  openPage('2026-01');
  const button = await screen.findByRole('button', { name: '입금' });
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([receipt('2026-02', 50000)]);
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-02-16', amount: 50000 } } as never);
  fireEvent.click(button);
  await waitFor(() => expect(officeService.getAllTransactions).toHaveBeenCalledTimes(3));
  expect(officeService.recordTeamTransaction).not.toHaveBeenCalled();
  expect(toast.error).toHaveBeenCalled();
});

test('기존 지급 액수가 손상되면 0원으로 간주해 전액을 다시 지급하지 않는다', async () => {
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([{
    ...receipt('2026-02', NaN), type: 'expense', category: 'TEAM_SETTLEMENT_PAYOUT'
  }]);
  openPage();
  await waitFor(() => expect(screen.queryByRole('status')).not.toBeInTheDocument());
  expect(screen.getByRole('alert')).toHaveTextContent('거래');
  expect(screen.queryByRole('button', { name: '지급' })).not.toBeInTheDocument();
});

test('이미 기록한 지급액이 최신 지급 가능액보다 크면 처리완료 대신 초과분을 알린다', async () => {
  jest.mocked(officeService.getAllTransactions).mockResolvedValue([{
    ...receipt('2026-02', 700000), type: 'expense', category: 'TEAM_SETTLEMENT_PAYOUT'
  }]);
  openPage();
  await screen.findByText('가상팀');
  expect(screen.getByText('지급 초과 40,000원')).toBeVisible();
  expect(screen.getByRole('button', { name: '지급' })).toBeDisabled();
});

test('재확인한 잔액과 정산·유보금 버전을 함께 전달해 지급을 등록한다', async () => {
  openPage();
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true, value: { date: '2026-02-10', amount: 200000 } } as never);
  fireEvent.click(await screen.findByRole('button', { name: '지급' }));
  await waitFor(() => expect(officeService.recordTeamTransaction).toHaveBeenCalledWith(expect.objectContaining({
    mode: 'payout', teamId: 'test', yearMonth: '2026-02', amount: 200000, outstanding: 660000, recorded: 0,
    configChecks: expect.arrayContaining([reserve, { id: 'team_settlement_2026-01__test', data: undefined }])
  })));
  expect(officeService.getAllTransactions).toHaveBeenCalledTimes(3);
});

test('확정은 검토한 문서와 변경 검토 함수를 함께 전달하고 별도 사무실비 쓰기를 하지 않는다', async () => {
  openPage();
  jest.mocked(Swal.fire).mockResolvedValue({ isConfirmed: true } as never);
  fireEvent.click(await screen.findByRole('button', { name: '확정' }));
  await waitFor(() => expect(teamSettlementService.saveAndConfirmTeamSettlement).toHaveBeenCalledWith(
    settlement('2026-02'), expect.any(Function)
  ));
  expect(officeService.setTransaction).not.toHaveBeenCalled();
  expect(toast.success).toHaveBeenCalledWith('팀정산을 확정했습니다.');
});
