import { toast } from '../../utils/swal';
import React from 'react';
import '@testing-library/jest-dom';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import * as XLSX from 'xlsx-js-style';
import DailyAdvanceWorkbookPage from './DailyAdvanceWorkbookPage';
import { renderDayLookupCanvas } from './utils/dayLookupImage';
import { dailyReportService } from '../../services/dailyReportService';
import { manpowerService } from '../../services/manpowerService';
import { teamService } from '../../services/teamService';
import { teamSettlementService } from '../../services/teamSettlementService';
import { dailyAdvanceStatementRecruiterFeeService } from '../../services/dailyAdvanceStatementRecruiterFeeService';
import { dailyAdvanceStatementMemoService } from '../../services/dailyAdvanceStatementMemoService';
import { dailyAdvanceWorkbookProfileService } from '../../services/dailyAdvanceWorkbookProfileService';

jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { getWorkerRows: jest.fn() } }));
jest.mock('../../services/manpowerService', () => ({ manpowerService: { getWorkers: jest.fn() } }));
jest.mock('../../services/teamService', () => ({ teamService: { getTeams: jest.fn() } }));
jest.mock('../../services/teamSettlementService', () => ({
  teamSettlementService: { getTeamDisplayOrder: jest.fn() },
}));
jest.mock('../../services/dailyAdvanceWorkbookProfileService', () => ({
  dailyAdvanceWorkbookProfileService: { getProfiles: async () => [], saveProfiles: jest.fn() },
}));
jest.mock('../../services/dailyAdvanceStatementRecruiterFeeService', () => ({
  dailyAdvanceStatementRecruiterFeeService: {
    getFeesByMonth: jest.fn(),
    subscribeFeesByMonth: () => () => {},
    saveFees: jest.fn().mockResolvedValue(undefined),
  },
}));
jest.mock('../../services/dailyAdvanceStatementMemoService', () => ({
  DAILY_ADVANCE_STATEMENT_MEMO_LIMIT: 3000,
  dailyAdvanceStatementMemoService: {
    loadTeamMemo: jest.fn(), saveTeamMemo: jest.fn(), deleteTeamMemo: jest.fn(),
    loadWorkerMemos: jest.fn(), loadWorkerMemo: jest.fn(), saveWorkerMemo: jest.fn(),
  },
}));
jest.mock('../../contexts/AuthContext', () => ({ useAuth: () => ({ currentUser: { uid: 'daily-advance-qa' } }) }));
jest.mock('../../services/storageService', () => ({ storageService: {} }));
jest.mock('../../utils/swal', () => ({ toast: { success: jest.fn() } }));
jest.mock('html2canvas', () => jest.fn());
jest.mock('xlsx-js-style', () => ({ ...jest.requireActual('xlsx-js-style'), writeFile: jest.fn() }));

const fixtureMonth = '2026-02';
const fixtureRows = [
  { reportId: 'a-1', workerId: 'a', workerName: '검증가', teamId: 'team-a', date: `${fixtureMonth}-01`, manDay: 1, unitPrice: 100000, salaryModel: '용역팀' },
  { reportId: 'a-2', workerId: 'a', workerName: '검증가', teamId: 'team-a', date: `${fixtureMonth}-01`, manDay: 0.5, unitPrice: 100000, salaryModel: '용역팀' },
  { reportId: 'a-3', workerId: 'a', workerName: '검증가', teamId: 'team-a', date: `${fixtureMonth}-28`, manDay: 1, unitPrice: 100000, salaryModel: '용역팀' },
  { reportId: 'b-1', workerId: 'b', workerName: '검증나', teamId: 'team-b', date: `${fixtureMonth}-01`, manDay: 0.5, unitPrice: 200000, salaryModel: '용역팀' },
  { reportId: 'daily-1', workerId: 'daily', workerName: '일급검증', teamId: 'team-daily', date: `${fixtureMonth}-01`, manDay: 9, unitPrice: 100000, salaryModel: '일급제' },
];

const selectFixtureMonth = () => {
  const offset = Number(fixtureMonth.slice(0, 4)) - new Date().getFullYear();
  for (let i = 0; i < Math.abs(offset); i++) {
    fireEvent.click(screen.getByRole('button', { name: offset < 0 ? '이전 연도' : '다음 연도' }));
  }
  fireEvent.click(screen.getByRole('button', { name: '2월' }));
};

const openStatement = async (buttonName = '청구서') => {
  fireEvent.click(screen.getByRole('button', { name: buttonName }));
  await waitFor(() => expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeEnabled());
};

const openServiceTab = async () => {
  render(<DailyAdvanceWorkbookPage />);
  await screen.findByText('일급검증');
  selectFixtureMonth();
  await screen.findByText('일급검증');
  fireEvent.click(screen.getByRole('button', { name: /^용역팀$/ }));
  await screen.findByText('용역팀 정산 관리 (인력소개비 자동계산)');
};

const totalCells = () => within(screen.getByRole('row', { name: /^일자별 공수합계 / })).getAllByRole('cell');

const exportedSheet = () => {
  const calls = (XLSX.writeFile as jest.Mock).mock.calls;
  const workbook = calls[calls.length - 1][0] as XLSX.WorkBook;
  return workbook.Sheets['용역팀'];
};

const openDailyTeams = async (includeAnotherWorker = false) => {
  const additionalReportRows = includeAnotherWorker ? [
    { ...fixtureRows[0], reportId: 'additional-report', workerId: 'additional-worker', workerName: '검증다' },
  ] : [];
  (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue(
    [...fixtureRows.slice(0, 4), ...additionalReportRows].map(row => ({ ...row, salaryModel: '일급제' }))
  );
  (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
    { id: 'a', name: '검증가', teamId: 'team-a', salaryModel: '일급제' },
    { id: 'b', name: '검증나', teamId: 'team-b', salaryModel: '일급제' },
    ...(includeAnotherWorker ? [{ id: 'additional-worker', name: '검증다', teamId: 'team-a', salaryModel: '일급제' }] : []),
  ]);
  (teamService.getTeams as jest.Mock).mockResolvedValue([
    { id: 'team-a', name: '검증팀 A', color: '#2563eb' },
    { id: 'team-b', name: '검증팀 B', color: '#16a34a' },
  ]);
  render(<DailyAdvanceWorkbookPage />);
  await screen.findByText('검증가');
  selectFixtureMonth();
  await screen.findByText('검증가');
};

describe('대납출력부', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.mocked(dailyAdvanceStatementRecruiterFeeService.getFeesByMonth).mockResolvedValue([]);
    jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo).mockResolvedValue({ status: 'missing' });
    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemos).mockResolvedValue(new Map());
    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemo).mockResolvedValue('');
    jest.mocked(dailyAdvanceStatementMemoService.saveWorkerMemo).mockResolvedValue(true);
    window.localStorage.clear();
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue([]);
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue(fixtureRows);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
      { id: 'a', name: '검증가', teamId: 'team-a', salaryModel: '용역팀' },
      { id: 'b', name: '검증나', teamId: 'team-b', salaryModel: '용역팀' },
      { id: 'daily', name: '일급검증', teamId: 'team-daily', salaryModel: '일급제' },
    ]);
    (teamService.getTeams as jest.Mock).mockResolvedValue([
      { id: 'team-a', name: '검증팀 A', type: '용역' },
      { id: 'team-b', name: '검증팀 B', type: '용역' },
      { id: 'team-daily', name: '일급팀' },
    ]);
  });

  it('연도 탐색은 조회하지 않고 월 선택 시 일자를 그달 말일로 맞춘다', async () => {
    await openDailyTeams();
    const rows = jest.mocked(dailyReportService.getWorkerRows);
    rows.mockClear();
    fireEvent.click(screen.getByRole('button', { name: '이전 연도' }));
    expect(rows).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '12월' }));
    await screen.findByText('검증가');
    expect(screen.getByLabelText('일자')).toHaveValue('2025-12-31');
    fireEvent.click(screen.getByRole('button', { name: '다음 연도' }));
    fireEvent.click(screen.getByRole('button', { name: '1월' }));
    await screen.findByText('검증가');
    expect(rows).toHaveBeenLastCalledWith({ startDate: '2026-01-01', endDate: '2026-01-31' });
    expect(screen.getByRole('button', { name: '1월' })).toHaveAttribute('aria-pressed', 'true');
    for (const [label, offset] of [['전달', -1], ['이달', 0]] as const) {
      fireEvent.click(screen.getByRole('button', { name: label }));
      await screen.findByText('검증가');
      const now = new Date();
      const end = new Date(now.getFullYear(), now.getMonth() + offset + 1, 0);
      expect(screen.getByLabelText('일자')).toHaveValue(
        `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, '0')}-${end.getDate()}`
      );
    }
  });

  it('전날·다음날은 처음에는 오늘, 이후에는 선택한 일자를 기준으로 하루씩 이동한다', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2026, 11, 20, 0, 5));
      const rows = dailyReportService.getWorkerRows as jest.Mock;
      rows.mockResolvedValue([{ ...fixtureRows[4], date: '2026-12-19' }]);
      render(<DailyAdvanceWorkbookPage />);
      await screen.findByText('일급검증');
      const date = screen.getByLabelText('일자');
      expect(date).toHaveValue('2026-12-20');
      expect(screen.queryByRole('button', { name: '어제' })).not.toBeInTheDocument();
      const previous = screen.getByRole('button', { name: '전날' });
      const next = screen.getByRole('button', { name: '다음날' });
      rows.mockClear();
      fireEvent.click(previous);
      const day = screen.getByRole('region', { name: '일자별조회' });
      expect(date).toHaveValue('2026-12-19');
      expect(within(day).getByRole('spinbutton', { name: '일급검증 공수' })).toHaveValue(9);
      fireEvent.click(previous);
      expect(date).toHaveValue('2026-12-18');
      expect(within(day).getByText('선택한 일자에 조회 결과가 없습니다.')).toBeVisible();
      fireEvent.click(next);
      expect(within(day).getByText('2026-12-19')).toBeVisible();
      fireEvent.change(date, { target: { value: '2026-12-07' } });
      fireEvent.click(next);
      fireEvent.click(next);
      expect(date).toHaveValue('2026-12-09');
      expect(within(day).getByText('2026-12-09')).toBeVisible();
      expect(rows).not.toHaveBeenCalled();
    } finally {
      jest.useRealTimers();
    }
  });

  it('연말과 연초를 양방향으로 넘으면 조회 연월과 해당 월의 데이터도 함께 바뀐다', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2027, 0, 1, 0, 5));
      const rows = dailyReportService.getWorkerRows as jest.Mock;
      rows.mockResolvedValue([{ ...fixtureRows[4], date: '2026-12-31' }]);
      render(<DailyAdvanceWorkbookPage />);
      await screen.findByText('일급검증');
      fireEvent.click(screen.getByRole('button', { name: '다음 연도' }));
      fireEvent.click(screen.getByRole('button', { name: '전날' }));
      const day = await screen.findByRole('region', { name: '일자별조회' });
      expect(within(day).getByRole('spinbutton', { name: '일급검증 공수' })).toHaveValue(9);
      expect(screen.getByLabelText('일자')).toHaveValue('2026-12-31');
      expect(screen.getByRole('button', { name: '12월' })).toHaveAttribute('aria-pressed', 'true');
      expect(rows).toHaveBeenLastCalledWith({ startDate: '2026-12-01', endDate: '2026-12-31' });
      rows.mockResolvedValue([{ ...fixtureRows[4], date: '2027-01-01', manDay: 2 }]);
      fireEvent.click(screen.getByRole('button', { name: '다음날' }));
      const january = await screen.findByRole('region', { name: '일자별조회' });
      expect(within(january).getByRole('spinbutton', { name: '일급검증 공수' })).toHaveValue(2);
      expect(screen.getByLabelText('일자')).toHaveValue('2027-01-01');
      expect(screen.getByRole('button', { name: '1월' })).toHaveAttribute('aria-pressed', 'true');
      expect(rows).toHaveBeenLastCalledWith({ startDate: '2027-01-01', endDate: '2027-01-31' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('윤년 2월 말에 다음날과 전날을 빠르게 눌러도 늦게 도착한 3월 자료를 노출하지 않는다', async () => {
    jest.useFakeTimers();
    try {
      jest.setSystemTime(new Date(2024, 1, 28, 23, 55));
      const rows = dailyReportService.getWorkerRows as jest.Mock;
      rows.mockResolvedValue([{ ...fixtureRows[4], date: '2024-02-29' }]);
      render(<DailyAdvanceWorkbookPage />);
      await screen.findByText('일급검증');
      const next = screen.getByRole('button', { name: '다음날' });
      fireEvent.click(next);
      expect(screen.getByLabelText('일자')).toHaveValue('2024-02-29');
      let finishMarch!: (rows: never[]) => void;
      const march = new Promise<never[]>(resolve => { finishMarch = resolve; });
      rows.mockReturnValueOnce(march);
      fireEvent.click(next);
      expect(screen.getByLabelText('일자')).toHaveValue('2024-03-01');
      fireEvent.click(screen.getByRole('button', { name: '전날' }));
      await screen.findByRole('region', { name: '일자별조회' });
      await act(async () => { finishMarch([]); await march; });
      expect(screen.getByLabelText('일자')).toHaveValue('2024-02-29');
      expect(screen.getByRole('spinbutton', { name: '일급검증 공수' })).toHaveValue(9);
      expect(rows).toHaveBeenLastCalledWith({ startDate: '2024-02-01', endDate: '2024-02-29' });
    } finally {
      jest.useRealTimers();
    }
  });

  it('월 버튼을 연속으로 눌러도 이전 달 응답이 새 청구서를 덮어쓰지 않는다', async () => {
    await openDailyTeams();
    fireEvent.click(screen.getByRole('button', { name: '청구서' }));
    await screen.findByText('2026년 2월 검증팀 A 청구서');
    let resolveMarch!: (rows: never[]) => void;
    const march = new Promise<never[]>(resolve => { resolveMarch = resolve; });
    (dailyReportService.getWorkerRows as jest.Mock).mockReturnValueOnce(march).mockResolvedValueOnce([
      { ...fixtureRows[0], salaryModel: '일급제', date: '2026-04-01' },
    ]);
    fireEvent.click(screen.getByRole('button', { name: '3월' }));
    fireEvent.click(screen.getByRole('button', { name: '4월' }));
    await screen.findByText('2026년 4월 검증팀 A 청구서');
    await act(async () => { resolveMarch([]); await march; });
    expect(screen.getByText('2026년 4월 검증팀 A 청구서')).toBeVisible();
    expect(screen.getByText('검증가')).toBeVisible();
  });

  it('팀청구 미리보기는 지정한 월·팀의 대납출력부 청구서를 만들고 소개비를 별도로 보여주며 청구액에 포함한다', async () => {
    jest.mocked(dailyAdvanceStatementRecruiterFeeService.getFeesByMonth).mockResolvedValue([
      { month: fixtureMonth, teamKey: 'team-daily', workerId: 'daily', amount: 120000 },
      { month: fixtureMonth, teamKey: 'team-a', workerId: 'a', amount: 999000 },
    ]);
    (dailyReportService.getWorkerRows as jest.Mock).mockImplementation(async (params?: { startDate?: string }) => {
      if (params?.startDate !== '2026-02-01') throw new Error('선택 월 밖의 근무 이력 조회 실패');
      return fixtureRows;
    });
    render(<DailyAdvanceWorkbookPage statementContext={{ month: fixtureMonth, teamId: 'team-daily', teamName: '일급팀' }} />);
    const row = await screen.findByRole('row', { name: /^1 일급검증/ });
    const cells = within(row).getAllByRole('cell');
    expect(cells[cells.length - 2]).toHaveTextContent('120,000');
    expect(cells[cells.length - 1]).toHaveTextContent('1,020,000');
    expect(screen.getByLabelText('인력소개비 합계')).toHaveTextContent('120,000원');
    expect(screen.getByLabelText('청구금액 합계')).toHaveTextContent('1,020,000원');
    expect(screen.getByText('2026년 2월 일급팀 청구서')).toBeVisible();
    expect(screen.queryByRole('region', { name: '기존 팀 청구메모' })).not.toBeInTheDocument();
    expect(dailyAdvanceStatementMemoService.loadTeamMemo).not.toHaveBeenCalled();
    expect(dailyAdvanceStatementMemoService.loadWorkerMemos).not.toHaveBeenCalled();
    expect(screen.queryByText('검증가')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /인력소개비 저장/ })).not.toBeInTheDocument();
    expect(dailyAdvanceStatementRecruiterFeeService.saveFees).not.toHaveBeenCalled();
    expect(dailyReportService.getWorkerRows).toHaveBeenCalledWith({ startDate: '2026-02-01', endDate: '2026-02-28' });
    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const workbook = (XLSX.writeFile as jest.Mock).mock.calls[0][0] as XLSX.WorkBook;
    const exported = XLSX.utils.sheet_to_json(workbook.Sheets['청구서'], { header: 1 });
    expect(JSON.stringify(exported)).toContain('120000');
    expect(JSON.stringify(exported)).toContain('1020000');
  });

  it('대납출력부에 내역이 없는 팀도 지정한 팀의 빈 청구서를 보여주고 다른 팀으로 바꾸지 않는다', async () => {
    render(<DailyAdvanceWorkbookPage statementContext={{ month: fixtureMonth, teamId: 'empty-team', teamName: '자료없는 팀' }} />);
    expect(await screen.findByText('2026년 2월 자료없는 팀 청구서')).toBeVisible();
    expect(screen.getByText('청구서로 만들 데이터가 없습니다.')).toBeVisible();
    expect(screen.queryByText('일급검증')).not.toBeInTheDocument();
    expect(screen.getByLabelText('인력소개비 합계')).toHaveTextContent('0원');
  });

  it('용역 청구 미리보기는 현재 팀만 표시하고 이전 달을 포함한 소개비와 엑셀 금액이 일치한다', async () => {
    const history = [27, 28, 29, 30].map(day => ({ ...fixtureRows[0], date: `2026-01-${day}` }));
    jest.mocked(dailyReportService.getWorkerRows).mockImplementation(async params => (params?.startDate === '1900-01-01' ? [...history, ...fixtureRows] : fixtureRows) as any);
    jest.mocked(teamService.getTeams).mockResolvedValue([{ id: 'team-a', legacyId: 'old-a', name: '검증팀 A' }] as any);
    render(<DailyAdvanceWorkbookPage statementContext={{ month: fixtureMonth, teamId: 'old-a', teamName: '검증팀 A', kind: 'service' }} />);
    expect(await screen.findByText('2026년 2월 검증팀 A 용역비 청구서')).toBeVisible();
    expect(screen.queryByText('검증나')).not.toBeInTheDocument();
    expect(screen.queryByText('일급검증')).not.toBeInTheDocument();
    const cells = totalCells();
    expect(cells[29]).toHaveTextContent('2.5');
    expect(cells[30]).toHaveTextContent('60,000');
    expect(cells[31]).toHaveTextContent('310,000');
    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const workbook = (XLSX.writeFile as jest.Mock).mock.calls[0][0] as XLSX.WorkBook;
    const rows = XLSX.utils.sheet_to_json<Array<string | number>>(workbook.Sheets['청구서'], { header: 1 });
    expect(rows[rows.length - 1].slice(-3)).toEqual([2.5, 60000, 310000]);
    expect(screen.getByLabelText('노무비 합계')).toHaveTextContent('250,000원');
    expect(screen.getByLabelText('인력소개비 합계')).toHaveTextContent('60,000원');
  });

  it('용역 내역이 없는 팀은 다른 팀 자료로 바뀌지 않는다', async () => {
    render(<DailyAdvanceWorkbookPage statementContext={{ month: fixtureMonth, teamId: 'empty-team', teamName: '빈 팀', kind: 'service' }} />);
    expect(await screen.findByText('청구서로 만들 데이터가 없습니다.')).toBeVisible();
    expect(screen.queryByText('검증가')).not.toBeInTheDocument();
    expect(screen.queryByText('검증나')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '화면복사' })).toBeDisabled();
  });

  it('용역 이력 조회가 실패하면 부정확한 청구서와 다운로드를 막는다', async () => {
    const warning = jest.spyOn(console, 'warn').mockImplementation(() => {});
    jest.mocked(dailyReportService.getWorkerRows).mockImplementation(async params => {
      if (params?.startDate === '1900-01-01') throw new Error('history-unavailable');
      return fixtureRows as any;
    });
    render(<DailyAdvanceWorkbookPage statementContext={{ month: fixtureMonth, teamId: 'team-a', teamName: '검증팀 A', kind: 'service' }} />);
    expect(await screen.findByRole('alert')).toHaveTextContent('용역팀 누적 근무일');
    expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeDisabled();
    expect(screen.queryByRole('table', { name: '용역비 청구 내역' })).not.toBeInTheDocument();
    warning.mockRestore();
  });

  it('같은 날 여러 일보와 소수 공수를 합산하고 일급제는 제외하며 선택한 팀만 집계한다', async () => {
    await openServiceTab();
    const cells = totalCells();
    expect(cells).toHaveLength(33); // 병합 제목 + 28일 + 월 합계 3칸 + 비고
    expect(cells[1]).toHaveTextContent(/^2$/);
    expect(cells[2]).toHaveTextContent(/^-$/);
    expect(cells[28]).toHaveTextContent(/^1$/);
    expect(cells[29]).toHaveTextContent(/^3$/);
    expect(cells[30]).toHaveTextContent('180,000');
    expect(cells[31]).toHaveTextContent('530,000');

    fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
    const filtered = totalCells();
    expect(filtered[1]).toHaveTextContent(/^1.5$/);
    expect(filtered[29]).toHaveTextContent(/^2.5$/);
    expect(filtered[30]).toHaveTextContent('120,000');
    expect(filtered[31]).toHaveTextContent('370,000');
    expect(screen.queryByText('검증나')).not.toBeInTheDocument();
  });

  it('엑셀에도 같은 합계와 병합·강조 서식을 포함한다', async () => {
    await openServiceTab();
    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const sheet = exportedSheet();
    const rows = XLSX.utils.sheet_to_json<Array<string | number>>(sheet, { header: 1 });
    const totals = rows[rows.length - 1];
    expect(totals).toEqual(['일자별 공수합계', '', 2, ...Array(26).fill('-'), 1, 3, 180000, 530000, '']);
    expect(sheet['!merges']).toContainEqual({ s: { r: 3, c: 0 }, e: { r: 3, c: 1 } });
    expect(sheet.A4.s.fill.fgColor.rgb).toBe('E6B9B8');

    fireEvent.click(screen.getByRole('button', { name: '검증팀 B 선택' }));
    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const filteredRows = XLSX.utils.sheet_to_json<Array<string | number>>(exportedSheet(), { header: 1 });
    expect(filteredRows[filteredRows.length - 1]).toEqual([
      '일자별 공수합계', '', 0.5, ...Array(27).fill('-'), 0.5, 60000, 160000, '',
    ]);
  });

  it('용역팀 데이터가 없으면 빈 상태만 표시한다', async () => {
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([fixtureRows[4]]);
    await openServiceTab();
    expect(screen.getByText(/용역팀 데이터가 없습니다/)).toBeInTheDocument();
    expect(screen.queryByText('일자별 공수합계')).not.toBeInTheDocument();
  });

  it('색상 팀 버튼의 선택을 청구서와 다른 시트, 엑셀에서 함께 사용한다', async () => {
    await openDailyTeams();
    expect(screen.queryByLabelText('청구서 팀')).not.toBeInTheDocument();
    const teamB = screen.getByRole('button', { name: '검증팀 B 선택' });
    expect(teamB.style.getPropertyValue('--advance-team-color')).toBe('#16a34a');
    fireEvent.click(teamB);
    await openStatement();
    expect(teamB).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText('2026년 2월 검증팀 B 청구서')).toBeInTheDocument();
    expect(screen.getByText('검증나')).toBeInTheDocument();
    expect(screen.queryByText('검증가')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '전체 보기' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const [book, filename] = (XLSX.writeFile as jest.Mock).mock.calls[0];
    const rows = XLSX.utils.sheet_to_json<Array<string | number>>(book.Sheets['청구서'], { header: 1 });
    expect(filename).toContain('검증팀_B');
    expect(rows[0][0]).toContain('검증팀 B');
    expect(rows[1].slice(-2)).toEqual(['청구금액', '청구메모']);
    expect(rows[2][1]).toBe('검증나');
    expect(rows[rows.length - 1].slice(-4)).toEqual([0.5, 0, 100000, '']);
    expect(rows.flat()).not.toContain('검증가');

    fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
    expect(screen.getByText('2026년 2월 검증팀 A 청구서')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '인원DB' }));
    expect(screen.getByText('검증가')).toBeInTheDocument();
    expect(screen.queryByText('검증나')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '전체 보기' }));
    expect(screen.getByText('검증나')).toBeInTheDocument();
  });

  it('전체 팀에서 청구서를 열면 회사 공통 순서의 첫 팀을 선택한다', async () => {
    (teamSettlementService.getTeamDisplayOrder as jest.Mock).mockResolvedValue(['team-b', 'team-a']);
    await openDailyTeams();
    await openStatement();
    await screen.findByText('2026년 2월 검증팀 B 청구서');
    const buttons = within(screen.getByRole('group', { name: '팀 선택' })).getAllByRole('button');
    expect(buttons.map(button => button.getAttribute('aria-label'))).toEqual(['검증팀 B 선택', '검증팀 A 선택']);
    expect(buttons[0]).toHaveAttribute('aria-pressed', 'true');

    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([]);
    fireEvent.click(screen.getByRole('button', { name: '3월' }));
    await screen.findByText('선택한 조회월에 청구서로 만들 데이터가 없습니다.');
    expect(screen.queryByText('검증나')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '엑셀 다운로드' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /인력소개비 저장/ })).not.toBeInTheDocument();
  });

  it('청구금액 뒤의 작업자 청구메모를 팀·월별로 저장하고 해당 행과 엑셀에서 다시 불러온다', async () => {
    const saved = new Map([
      [`${fixtureMonth}:team-a`, new Map([['additional-worker', '같은 팀 다른 작업자 메모']])],
      [`${fixtureMonth}:team-b`, new Map([['b', 'B팀에 저장된 메모']])],
    ]);
    jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo).mockImplementation(async (_, teamKey) =>
      teamKey === 'team-a' ? { status: 'present', memo: '기존 팀 단위 메모' } : { status: 'missing' });
    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemos).mockImplementation(async (month, teamKey) => new Map(saved.get(`${month}:${teamKey}`)));
    jest.mocked(dailyAdvanceStatementMemoService.saveWorkerMemo).mockImplementation(async (month, teamKey, workerId, memo) => {
      const scope = `${month}:${teamKey}`;
      const memos = new Map(saved.get(scope));
      memos.set(workerId, memo);
      saved.set(scope, memos);
      return true;
    });

    await openDailyTeams(true);
    fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
    await openStatement();
    const sheet = within(screen.getByRole('table', { name: '팀 대납청구 내역' }));
    expect(sheet.getAllByRole('columnheader').slice(-2).map(header => header.textContent?.trim()))
      .toEqual(['청구금액', '청구메모']);
    expect(screen.getByText('기존 팀 청구메모', { selector: 'details summary' })).toBeVisible();
    expect(screen.getByText('기존 팀 단위 메모', { selector: 'details p' })).toBeInTheDocument();
    const memo = '단가 확인\n추가 확인 사항';
    fireEvent.click(sheet.getByRole('button', { name: '검증가 청구메모 입력' }));
    const editor = within(screen.getByRole('dialog', { name: '검증가 청구메모' })).getByRole('textbox', { name: '청구메모' });
    fireEvent.change(editor, { target: { value: memo } });
    fireEvent.click(screen.getByRole('button', { name: '청구메모 저장' }));
    const memoText = await sheet.findByText('단가 확인 추가 확인 사항', { selector: '[data-daily-advance-capture-root] span' });
    const memoCell = sheet.getAllByRole('cell').find(cell => within(cell).queryByRole('button', { name: '검증가 청구메모 수정' }));
    expect(memoCell).toContainElement(memoText);
    expect(sheet.getByText('같은 팀 다른 작업자 메모')).toBeVisible();
    expect(dailyAdvanceStatementMemoService.saveWorkerMemo).toHaveBeenCalledWith(fixtureMonth, 'team-a', 'a', memo, '');

    fireEvent.click(screen.getByRole('button', { name: '엑셀 다운로드' }));
    const workbook = (XLSX.writeFile as jest.Mock).mock.calls[0][0] as XLSX.WorkBook;
    const exported = XLSX.utils.sheet_to_json<string[]>(workbook.Sheets['청구서'], { header: 1 });
    expect(exported[1].slice(-2)).toEqual(['청구금액', '청구메모']);
    expect(exported.find(row => row[1] === '검증가')?.at(-1)).toBe(memo);
    expect(exported.find(row => row[1] === '검증다')?.at(-1)).toBe('같은 팀 다른 작업자 메모');
    expect(JSON.stringify(exported)).not.toContain('기존 팀 단위 메모');

    fireEvent.click(screen.getByRole('button', { name: '검증팀 B 선택' }));
    expect(await screen.findByText('B팀에 저장된 메모')).toBeVisible();
    expect(screen.queryByText('단가 확인 추가 확인 사항')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
    expect(await screen.findByText('단가 확인 추가 확인 사항')).toBeVisible();

    const nextMonth = '2026-03';
    jest.mocked(dailyReportService.getWorkerRows).mockResolvedValue([
      { ...fixtureRows[0], salaryModel: '일급제', date: `${nextMonth}-01` },
    ] as Awaited<ReturnType<typeof dailyReportService.getWorkerRows>>);
    fireEvent.click(screen.getByRole('button', { name: '3월' }));
    await screen.findByText('2026년 3월 검증팀 A 청구서');
    await waitFor(() => expect(screen.getByRole('button', { name: '검증가 청구메모 입력' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '검증가 청구메모 입력' }));
    expect(screen.getByRole('textbox', { name: '청구메모' })).toHaveValue('');
  });

  it('11월 기존 팀 메모는 같은 팀의 12월에 이월하지 않고 문서 없음과 빈 값을 구별한다', async () => {
    const team = jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo);
    const worker = jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemos);
    team.mockImplementation(async month => month === '2026-11'
      ? { status: 'present', memo: '11월 전용 가상 메모' } : { status: 'missing' });
    await openDailyTeams();
    fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
    const goToMonth = (month: number) => {
      (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([
        { ...fixtureRows[0], salaryModel: '일급제', date: `2026-${month}-01` },
      ]);
      fireEvent.click(screen.getByRole('button', { name: `${month}월` }));
    };
    goToMonth(11);
    await screen.findByText('검증가');
    await openStatement();
    await screen.findByText('11월 전용 가상 메모');
    expect(screen.queryByText('11월 전용 가상 메모', { selector: '[data-daily-advance-capture-root] *' })).not.toBeInTheDocument();
    team.mockClear();
    worker.mockClear();

    goToMonth(12);
    await screen.findByText('이달 청구서의 팀 정보로는 팀 메모 문서를 찾지 못했습니다.');
    expect(screen.queryByText('11월 전용 가상 메모')).not.toBeInTheDocument();
    expect(team.mock.calls).toEqual([['2026-12', 'team-a']]);
    expect(worker.mock.calls).toEqual([['2026-12', 'team-a']]);
    const panel = screen.getByRole('region', { name: '기존 팀 청구메모' });
    expect(panel).toHaveTextContent('2026-12 · 검증팀 A');
    const reload = within(panel).getByRole('button', { name: '팀 메모 다시 불러오기' });
    team.mockResolvedValueOnce({ status: 'empty' });
    fireEvent.click(reload);
    await within(panel).findByText('팀 메모 문서는 있지만 내용이 비어 있습니다.');
    team.mockResolvedValueOnce({ status: 'invalid' });
    fireEvent.click(reload);
    expect(await within(panel).findByRole('alert')).toHaveTextContent('형식을 확인할 수 없습니다');
    expect(screen.queryByRole('button', { name: /^팀 메모 (등록|수정|삭제)$/ })).not.toBeInTheDocument();
    expect(worker).toHaveBeenCalledTimes(1);
    expect(dailyAdvanceStatementMemoService.saveWorkerMemo).not.toHaveBeenCalled();
  });

  it('인원DB 저장 후 재조회가 끝나기 전에 청구서 메모 편집을 시작하지 않는다', async () => {
    let complete!: () => void;
    jest.mocked(dailyAdvanceWorkbookProfileService.saveProfiles)
      .mockImplementationOnce(() => new Promise<void>(resolve => { complete = resolve; }));
    await openDailyTeams();
    const profile = within(screen.getByRole('row', { name: /검증가/ }));
    fireEvent.change(profile.getAllByRole('textbox')[1], { target: { value: '가상 비고' } });
    fireEvent.click(screen.getByRole('button', { name: /수정 저장/ }));
    expect(dailyAdvanceWorkbookProfileService.saveProfiles).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '청구서' })).toBeDisabled();
    await act(async () => complete());
    await openStatement();
    expect(await screen.findByRole('button', { name: '팀 메모 등록' })).toBeEnabled();
  });

  it('선택한 월과 팀의 메모를 등록·수정하고 확인 후 삭제해도 작업자 메모를 보존한다', async () => {
    const service = jest.mocked(dailyAdvanceStatementMemoService);
    const first = { status: 'present', memo: '팀 공지\n첫 내용', revision: '42:1' } as const;
    const edited = { status: 'present', memo: '수정한 팀 공지', revision: '42:2' } as const;
    service.loadTeamMemo
      .mockResolvedValueOnce({ status: 'missing' })
      .mockResolvedValueOnce(first)
      .mockResolvedValueOnce(edited)
      .mockResolvedValueOnce({ status: 'empty', revision: '42:3' });
    service.loadWorkerMemos.mockResolvedValue(new Map([['a', '작업자 기록 유지']]));
    service.saveTeamMemo.mockResolvedValue(true);
    service.deleteTeamMemo.mockResolvedValue(true);
    await openDailyTeams();
    await openStatement();
    const panel = within(await screen.findByRole('region', { name: '기존 팀 청구메모' }));
    fireEvent.click(await panel.findByRole('button', { name: '팀 메모 등록' }));
    const dialog = within(screen.getByRole('dialog', { name: '팀 메모 등록' }));
    expect(dialog.getByText(/2026-02 · 검증팀 A/)).toBeVisible();
    const input = dialog.getByRole('textbox', { name: '팀 청구메모' });
    expect(input).toHaveAttribute('maxlength', '3000');
    fireEvent.change(input, { target: { value: '   ' } });
    const save = dialog.getByRole('button', { name: '팀 메모 저장' });
    expect(save).toBeDisabled();
    fireEvent.change(input, { target: { value: first.memo } });
    fireEvent.click(save);
    expect(await panel.findByText('팀 공지 첫 내용')).toBeVisible();
    expect(service.saveTeamMemo).toHaveBeenCalledWith(fixtureMonth, 'team-a', first.memo, { status: 'missing' });

    fireEvent.click(panel.getByRole('button', { name: '팀 메모 수정' }));
    const edit = screen.getByRole('textbox', { name: '팀 청구메모' });
    expect(edit).toHaveValue(first.memo);
    expect(screen.getByRole('button', { name: '팀 메모 저장' })).toBeDisabled();
    fireEvent.change(edit, { target: { value: edited.memo } });
    fireEvent.click(screen.getByRole('button', { name: '팀 메모 저장' }));
    expect(await panel.findByText(edited.memo)).toBeVisible();
    expect(service.saveTeamMemo).toHaveBeenLastCalledWith(fixtureMonth, 'team-a', edited.memo, first);

    fireEvent.click(panel.getByRole('button', { name: '팀 메모 삭제' }));
    const confirm = within(screen.getByRole('dialog', { name: '팀 메모 삭제' }));
    expect(confirm.getByText(edited.memo)).toBeVisible();
    fireEvent.click(confirm.getByRole('button', { name: '취소' }));
    expect(service.deleteTeamMemo).not.toHaveBeenCalled();
    fireEvent.click(panel.getByRole('button', { name: '팀 메모 삭제' }));
    fireEvent.click(screen.getByRole('button', { name: '삭제 확인' }));
    expect(await panel.findByRole('button', { name: '팀 메모 등록' })).toBeEnabled();
    expect(panel.getByText(/내용이 비어 있습니다/)).toBeVisible();
    expect(service.deleteTeamMemo).toHaveBeenCalledTimes(1);
    expect(service.deleteTeamMemo).toHaveBeenCalledWith(fixtureMonth, 'team-a', edited);
    expect(service.loadTeamMemo).toHaveBeenCalledTimes(4);
    expect(service.loadWorkerMemos).toHaveBeenCalledTimes(1);
    expect(service.saveWorkerMemo).not.toHaveBeenCalled();
    expect(screen.getByText('작업자 기록 유지')).toBeVisible();
  });

  it('팀 메모 충돌은 초안과 최신본을 비교한 뒤에만 다시 저장하고 삭제에는 새 확인을 요구한다', async () => {
    const service = jest.mocked(dailyAdvanceStatementMemoService);
    const latest = { status: 'present', memo: '다른 사용자 입력', revision: '1:4' } as const;
    service.loadTeamMemo
      .mockResolvedValueOnce({ status: 'empty' })
      .mockResolvedValueOnce(latest)
      .mockResolvedValueOnce({ status: 'present', memo: '내 초안', revision: '1:5' })
      .mockResolvedValueOnce({ status: 'present', memo: '삭제 전 선행 수정', revision: '1:6' });
    service.saveTeamMemo.mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    service.deleteTeamMemo.mockResolvedValueOnce(false);
    await openDailyTeams();
    await openStatement();
    fireEvent.click(await screen.findByRole('button', { name: '팀 메모 등록' }));
    fireEvent.change(screen.getByRole('textbox', { name: '팀 청구메모' }), { target: { value: '내 초안' } });
    fireEvent.click(screen.getByRole('button', { name: '팀 메모 저장' }));
    await screen.findByText(/다른 사용자가 팀 메모를 변경/);
    expect(screen.getByRole('button', { name: '팀 메모 저장' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '최신 팀 메모 불러오기' }));
    const review = within(await screen.findByRole('dialog', { name: '팀 메모 수정' }));
    expect(review.getByText(latest.memo)).toBeVisible();
    expect(review.getByRole('textbox')).toHaveValue('내 초안');
    fireEvent.click(review.getByRole('button', { name: '팀 메모 저장' }));
    await screen.findByText('내 초안', { selector: 'details p' });
    expect(service.saveTeamMemo).toHaveBeenLastCalledWith(fixtureMonth, 'team-a', '내 초안', latest);

    fireEvent.click(screen.getByRole('button', { name: '팀 메모 삭제' }));
    fireEvent.click(screen.getByRole('button', { name: '삭제 확인' }));
    await screen.findByText(/다른 사용자가 팀 메모를 변경/);
    expect(screen.getByRole('button', { name: '삭제 확인' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '최신 팀 메모 불러오기' }));
    await screen.findByText('삭제 전 선행 수정', { selector: 'details p' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(service.deleteTeamMemo).toHaveBeenCalledTimes(1);
  });

  it('팀 메모 권한 오류 때 입력을 유지하고 저장 성공으로 처리하지 않는다', async () => {
    const service = jest.mocked(dailyAdvanceStatementMemoService);
    service.saveTeamMemo.mockRejectedValueOnce({ code: 'permission-denied' });
    await openDailyTeams();
    await openStatement();
    fireEvent.click(await screen.findByRole('button', { name: '팀 메모 등록' }));
    fireEvent.change(screen.getByRole('textbox', { name: '팀 청구메모' }), { target: { value: '가상 초안' } });
    fireEvent.click(screen.getByRole('button', { name: '팀 메모 저장' }));
    expect(await screen.findByText('팀 메모를 변경할 권한이 없습니다.')).toBeVisible();
    expect(screen.getByRole('textbox', { name: '팀 청구메모' })).toHaveValue('가상 초안');
    expect(screen.getByRole('button', { name: '팀 메모 저장' })).toBeDisabled();
    expect(service.loadTeamMemo).toHaveBeenCalledTimes(1);
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('작업자 메모 조회만 실패하면 팀 메모는 표시하고 작업자 편집과 출력을 재조회까지 차단한다', async () => {
    jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo).mockResolvedValue({ status: 'present', memo: '팀 메모 유지' });
    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemos).mockRejectedValueOnce(new Error('offline'));
    await openDailyTeams();
    fireEvent.click(screen.getByRole('button', { name: '청구서' }));
    await screen.findByText('작업자 청구메모를 불러오지 못했습니다.');
    expect(await screen.findByText('팀 메모 유지')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '검증가 청구메모 입력' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '다시 불러오기' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '엑셀 다운로드' })).toBeEnabled());
    expect(dailyAdvanceStatementMemoService.loadTeamMemo).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: '검증가 청구메모 입력' })).toBeEnabled();
  });

  it('팀 메모만 실패해도 작업자 메모를 저장하고 팀 재조회 중에도 수정값을 보존한다', async () => {
    const team = jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo);
    team.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ status: 'present', memo: '팀 조회 복구' });
    await openDailyTeams();
    await openStatement();
    await screen.findByText(/팀 메모를 불러오지 못했습니다/);
    expect(screen.queryByRole('button', { name: /^팀 메모 (등록|수정|삭제)$/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/작업자 청구메모를 불러오지 못했습니다/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '검증가 청구메모 입력' }));
    fireEvent.change(screen.getByRole('textbox', { name: '청구메모' }), { target: { value: '작업자 수정 성공' } });
    fireEvent.click(screen.getByRole('button', { name: '청구메모 저장' }));
    await screen.findByText('작업자 수정 성공', { selector: 'span' });
    fireEvent.click(screen.getByRole('button', { name: '팀 메모 다시 불러오기' }));
    await screen.findByText('팀 조회 복구');
    expect(screen.getByText('작업자 수정 성공', { selector: 'span' })).toBeVisible();
    expect(dailyAdvanceStatementMemoService.loadWorkerMemos).toHaveBeenCalledTimes(1);
    expect(dailyAdvanceStatementMemoService.saveWorkerMemo).toHaveBeenCalledTimes(1);
  });

  it('등록 팀과 연결되지 않은 일보는 현재 청구서의 팀 정보로만 조회하고 안내한다', async () => {
    const detached = { ...fixtureRows[0], teamId: '', teamName: '가상 미연결팀', salaryModel: '일급제' };
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue([detached]);
    (teamService.getTeams as jest.Mock).mockResolvedValue([]);
    (manpowerService.getWorkers as jest.Mock).mockResolvedValue([
      { id: 'a', name: '검증가', teamName: detached.teamName, salaryModel: '일급제' },
    ]);
    render(<DailyAdvanceWorkbookPage />);
    await screen.findByText('검증가');
    selectFixtureMonth();
    await screen.findByText('검증가');
    await openStatement();
    await screen.findByText(/등록된 팀과 연결되지 않아/);
    expect(screen.queryByRole('button', { name: /^팀 메모 (등록|수정|삭제)$/ })).not.toBeInTheDocument();
    expect(jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo).mock.calls)
      .toEqual([[fixtureMonth, 'unresolved:가상미연결팀']]);
  });

  it('다른 팀으로 전환한 뒤 도착한 이전 팀 메모는 표시하지 않는다', async () => {
    let resolveFirst!: (value: { status: 'present'; memo: string }) => void;
    jest.mocked(dailyAdvanceStatementMemoService.loadTeamMemo)
      .mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce({ status: 'present', memo: '가상 B팀 메모' });
    await openDailyTeams();
    await openStatement();
    expect(screen.getByText('팀 메모를 불러오는 중입니다.')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: '검증팀 B 선택' }));
    await screen.findByText('가상 B팀 메모');
    await act(async () => resolveFirst({ status: 'present', memo: '뒤늦은 A팀 메모' }));
    expect(screen.queryByText('뒤늦은 A팀 메모')).not.toBeInTheDocument();
    expect(screen.getByText('가상 B팀 메모')).toBeInTheDocument();
  });

  it('작업자 청구메모가 동시에 변경된 경우 입력을 유지하고 저장된 내용을 다시 불러올 수 있다', async () => {
    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemos).mockResolvedValue(new Map([['a', '먼저 불러온 메모']]));
    jest.mocked(dailyAdvanceStatementMemoService.saveWorkerMemo).mockResolvedValue(false);
    await openDailyTeams();
    await openStatement();
    fireEvent.click(await screen.findByRole('button', { name: '검증가 청구메모 수정' }));
    const editor = await screen.findByDisplayValue('먼저 불러온 메모');
    fireEvent.change(editor, { target: { value: '입력 중인 내용' } });
    fireEvent.click(screen.getByRole('button', { name: '청구메모 저장' }));
    await screen.findByText(/다른 사용자가 청구메모를 수정했습니다/);
    expect(editor).toHaveValue('입력 중인 내용');
    expect(screen.getByRole('button', { name: '청구메모 저장' })).toBeDisabled();

    jest.mocked(dailyAdvanceStatementMemoService.loadWorkerMemo).mockResolvedValue('다른 사용자가 저장한 메모');
    fireEvent.click(screen.getByRole('button', { name: '저장된 메모 불러오기' }));
    expect(await screen.findByDisplayValue('다른 사용자가 저장한 메모')).toBeVisible();
  });

  it('실제 소개비 청구일만 선택·해제하고 금액을 바꾸지 않아도 날짜를 저장한다', async () => {
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    try {
      jest.mocked(dailyAdvanceStatementRecruiterFeeService.getFeesByMonth).mockResolvedValue([{ month: fixtureMonth, teamKey: 'team-a', workerId: 'a', amount: 120000, chargeDates: [`${fixtureMonth}-03`] }]);
      await openDailyTeams();
      fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
      await openStatement();
      fireEvent.click(screen.getByRole('button', { name: '검증가 소개비 발생일 지정' }));
      const dialog = within(screen.getByRole('dialog', { name: '검증가 소개비 발생일' }));
      expect(dialog.getByRole('button', { name: `${fixtureMonth}-03 소개비 발생일` })).toHaveAttribute('aria-pressed', 'true');
      fireEvent.click(dialog.getByRole('button', { name: `${fixtureMonth}-03 소개비 발생일` }));
      fireEvent.click(dialog.getByRole('button', { name: `${fixtureMonth}-05 소개비 발생일` }));
      fireEvent.click(dialog.getByRole('button', { name: '선택 완료' }));
      expect(screen.getByRole('button', { name: '검증가 소개비 발생일 지정' })).toHaveTextContent('발생 1일');
      fireEvent.click(screen.getByRole('button', { name: '인력소개비 저장 (1)' }));
      await waitFor(() => expect(dailyAdvanceStatementRecruiterFeeService.saveFees).toHaveBeenCalledWith([
        expect.objectContaining({ month: fixtureMonth, teamKey: 'team-a', workerId: 'a', amount: 120000, chargeDates: [`${fixtureMonth}-05`] })
      ]));
      await waitFor(() => expect(screen.queryByRole('button', { name: '인력소개비 저장 (1)' })).not.toBeInTheDocument());
      fireEvent.click(screen.getByRole('button', { name: '검증팀 B 선택' }));
      expect(screen.getByRole('button', { name: '검증나 소개비 발생일 지정' })).toHaveTextContent('발생일 지정');
      await openStatement('검증팀 A 선택');
      expect(screen.getByRole('button', { name: '검증가 소개비 발생일 지정' })).toHaveTextContent('발생 1일');
    } finally { alert.mockRestore(); }
  });

  it('팀을 전환해도 소개비 초안이 섞이지 않고 선택한 팀의 소개비만 저장한다', async () => {
    const alert = jest.spyOn(window, 'alert').mockImplementation(() => {});
    try {
      await openDailyTeams();
      fireEvent.click(screen.getByRole('button', { name: '검증팀 A 선택' }));
      await openStatement();
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '12000' } });
      fireEvent.click(screen.getByRole('button', { name: '검증팀 B 선택' }));
      expect(screen.getByPlaceholderText('0')).toHaveValue('');
      fireEvent.change(screen.getByPlaceholderText('0'), { target: { value: '34000' } });
      fireEvent.click(screen.getByRole('button', { name: /인력소개비 저장/ }));
      await waitFor(() => expect(dailyAdvanceStatementRecruiterFeeService.saveFees).toHaveBeenCalledWith([
        expect.objectContaining({ month: fixtureMonth, teamKey: 'team-b', workerId: 'b', amount: 34000 }),
      ]));
      await waitFor(() => expect(toast.success).toHaveBeenCalledWith('청구서 인력소개비를 저장했습니다.'));
      expect(alert).not.toHaveBeenCalled();
      await openStatement('검증팀 A 선택');
      expect(screen.getByPlaceholderText('0')).toHaveValue('12000');
      expect(screen.getByRole('button', { name: '인력소개비 저장 (1)' })).toBeInTheDocument();
    } finally {
      alert.mockRestore();
    }
  });

  it('일자별조회 열 순서는 StrictMode에서 다시 열어도 유지되고 기본 순서로 되돌릴 수 있다', async () => {
    const storageKey = 'column_order_daily_advance_day_lookup_daily-advance-qa';
    window.localStorage.setItem(storageKey, JSON.stringify(['note', 'teamName', 'note', 'removed-column']));
    const defaultHeaders = ['팀', '이름', '현장', '공수', '실지급금', '청구금액', '은행명', '예금주명', '계좌번호', '비고'];
    const openLookup = async () => {
      const view = render(<React.StrictMode><DailyAdvanceWorkbookPage /></React.StrictMode>);
      await screen.findByText('일급검증');
      fireEvent.click(screen.getByRole('button', { name: '일자별조회' }));
      await screen.findByRole('region', { name: '일자별조회' });
      return view;
    };
    const headers = () => within(screen.getByRole('region', { name: '일자별조회' }))
      .getAllByRole('columnheader').map(header => header.textContent);

    const first = await openLookup();
    expect(headers()).toEqual(['비고', ...defaultHeaders.slice(0, -1)]);
    fireEvent.click(screen.getByRole('button', { name: '열 순서 설정' }));
    const settings = within(screen.getByRole('dialog', { name: '일자별조회 열 순서' }));
    expect(settings.getByRole('button', { name: '비고 앞으로 이동' })).toBeDisabled();
    fireEvent.click(settings.getByRole('button', { name: '비고 뒤로 이동' }));
    fireEvent.click(settings.getByRole('button', { name: '완료' }));
    first.unmount();

    await openLookup();
    expect(headers()).toEqual(['팀', '비고', ...defaultHeaders.slice(1, -1)]);
    fireEvent.click(screen.getByRole('button', { name: '열 순서 설정' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: '일자별조회 열 순서' })).getByRole('button', { name: '기본 순서' }));
    fireEvent.click(screen.getByRole('button', { name: '완료' }));
    expect(headers()).toEqual(defaultHeaders);
  });

  it('일자별조회 이미지는 선택한 열 순서, 수정 공수와 금액, 빈 날짜 안내를 포함한다', async () => {
    const note = '마지막 열 비고';
    (dailyReportService.getWorkerRows as jest.Mock).mockResolvedValue(
      fixtureRows.map(row => ({ ...row, workContent: note }))
    );
    await openServiceTab();
    fireEvent.click(screen.getByRole('button', { name: '일자별조회' }));
    fireEvent.click(screen.getByRole('button', { name: '일급팀 선택' }));
    fireEvent.change(screen.getByLabelText('일자'), { target: { value: `${fixtureMonth}-01` } });
    fireEvent.change(screen.getByRole('spinbutton'), { target: { value: '1.5' } });

    const root = screen.getByRole('region', { name: '일자별조회' });
    const drawText = jest.fn();
    const context = {
      fillText: drawText, scale: jest.fn(), fillRect: jest.fn(), strokeRect: jest.fn(),
      measureText: (value: string) => ({ width: value.length * 8 }),
    };
    const getContext = jest.spyOn(HTMLCanvasElement.prototype, 'getContext')
      .mockReturnValue(context as unknown as CanvasRenderingContext2D);
    const cellBounds = jest.spyOn(HTMLTableCellElement.prototype, 'getBoundingClientRect')
      .mockReturnValue({ x: -300, width: 120 } as DOMRect);
    try {
      expect(renderDayLookupCanvas(root, () => 1).width).toBe(1200);
      const text = drawText.mock.calls.map(([value]) => value);
      expect(text).toEqual(expect.arrayContaining([
        '일자', `${fixtureMonth}-01`, '선택일 공수', '선택일 실지급금', '선택일 청구금 합계',
        '일급검증', '1.5', '127,500', '150,000', '비고', note,
      ]));
      expect(text).not.toContain('검증가');
      expect(drawText.mock.calls.find(([value]) => value === note)?.[1]).toBeGreaterThan(1080);

      fireEvent.click(screen.getByRole('button', { name: '열 순서 설정' }));
      const settings = within(screen.getByRole('dialog', { name: '일자별조회 열 순서' }));
      fireEvent.click(settings.getByRole('button', { name: '비고 앞으로 이동' }));
      fireEvent.click(settings.getByRole('button', { name: '완료' }));
      expect(within(root).getAllByRole('columnheader').slice(-2).map(header => header.textContent)).toEqual(['비고', '계좌번호']);
      expect(within(within(root).getAllByRole('row')[1]).getAllByRole('cell')[8]).toHaveTextContent(note);
      drawText.mockClear();
      renderDayLookupCanvas(root, () => 1);
      expect(drawText.mock.calls.find(([value]) => value === note)?.[1]).toBeLessThan(1080);

      fireEvent.change(screen.getByLabelText('일자'), { target: { value: `${fixtureMonth}-02` } });
      drawText.mockClear();
      renderDayLookupCanvas(root, () => 1);
      expect(drawText.mock.calls.map(([value]) => value)).toEqual(expect.arrayContaining([
        `${fixtureMonth}-02`, '0', '선택한 일자에 조회 결과가 없습니다.',
      ]));
    } finally {
      cellBounds.mockRestore();
      getContext.mockRestore();
    }
  });
});
