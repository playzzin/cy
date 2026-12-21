import { getDocs, where } from 'firebase/firestore';
import { teamSettlementService } from './teamSettlementService';
import { dailyReportService } from './dailyReportService';
import { siteService } from './siteService';
import type { Team } from './teamService';

jest.mock('../config/firebase', () => ({ db: {}, auth: {}, functions: {}, storage: {} }));
jest.mock('firebase/firestore', () => ({
  ...jest.requireActual('firebase/firestore'), getDocs: jest.fn(), collection: jest.fn(),
  query: jest.fn(), documentId: () => '__name__', where: jest.fn()
}));
jest.mock('./teamService', () => ({ teamService: { getTeams: jest.fn() } }));
jest.mock('./siteService', () => ({ siteService: { getSites: jest.fn() } }));
jest.mock('./dailyReportService', () => ({
  dailyReportService: { getReportsByRange: jest.fn() },
  toDailyReportWorkerRows: (reports: unknown[]) => reports,
}));
jest.mock('./systemMessageService', () => ({ systemMessageService: { notifyTeamSettlementEvent: jest.fn() } }));
jest.mock('../utils/swal', () => ({ toast: { error: jest.fn(), success: jest.fn(), warning: jest.fn() } }));

const month = '2026-12';
const teams = [
  { id: 'alpha', name: '가상 1팀', legacyId: 'old-alpha' },
  { id: 'beta', name: '가상 2팀' },
  { id: 'gamma', name: '가상 3팀' },
] as Team[];
function stored(id: string, confirmed: boolean, extra = {}) {
  const saved = {
    yearMonth: month, teamId: id, teamName: id, updatedAt: '2026-12-01T00:00:00.000Z',
    confirmedAt: confirmed ? '2026-12-02T00:00:00.000Z' : null,
    summary: { prevCarryover: 0, deposit: 0 }, purchases: [],
    sales: [{ id: 'direct', source: 'auto', origin: 'daily_report', kind: '직영', siteName: '지난 현장', manDay: 2, amount: 0 }],
    deductions: [{ id: 'office', origin: 'office_expense', source: 'auto', category: '사무실비', amount: 23000 }],
    ...extra
  };
  return { id: 'team_settlement_' + month + '__' + id, data: () => ({ data: JSON.stringify(saved) }) };
}

beforeEach(() => {
  jest.clearAllMocks();
  (getDocs as jest.Mock).mockResolvedValue([]);
  (siteService.getSites as jest.Mock).mockResolvedValue([{ id: 's', name: '현장', responsibleTeamId: 'gamma' }]);
  (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue([]);
});

test('미확정은 그 달 담당팀 일보로 다시 계산하고 확정은 이전 단가와 저장 차액을 보존한다', async () => {
  (getDocs as jest.Mock).mockResolvedValue([stored('alpha', false), stored('beta', true)]);
  (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue([
    { siteId: 's', responsibleTeamId: 'old-alpha', siteType: '직영', manDay: 21.5 },
    { siteId: 'old-site', responsibleTeamName: '가상1팀', siteType: '도급', manDay: 48 },
    { siteId: 's', responsibleTeamId: 'beta', siteType: '도급', manDay: 100 },
    { siteId: 's', responsibleTeamId: 'alpha', siteType: '지원', manDay: 10 },
    { siteId: 's', siteType: '도급', manDay: 0.5 }
  ]);
  const save = jest.spyOn(teamSettlementService, 'saveTeamSettlement');
  const rows = await teamSettlementService.getOfficeFees(month, teams);
  expect(rows[0]).toMatchObject({ status: 'draft', directManDay: 21.5, directAmount: 107500, contractAmount: 480000, adjustment: 0, total: 587500 });
  expect(rows[1]).toMatchObject({ status: 'confirmed', directRate: 10000, directAmount: 20000, adjustment: 3000, total: 23000 });
  expect(rows[2]).toMatchObject({ status: 'draft', contractAmount: 5000, total: 5000 });
  expect(getDocs).toHaveBeenCalledTimes(1);
  expect(where).toHaveBeenCalledWith('__name__', 'in', teams.map(t => 'team_settlement_2026-12__' + t.id));
  expect(dailyReportService.getReportsByRange).toHaveBeenCalledTimes(1);
  expect(dailyReportService.getReportsByRange).toHaveBeenCalledWith('2026-12-01', '2026-12-31');
  expect(save).not.toHaveBeenCalled();
  save.mockRestore();
});

test('전부 확정됐거나 저장 자료가 잘못됐으면 일보를 읽지 않고 오류 팀을 구분한다', async () => {
  (getDocs as jest.Mock).mockResolvedValue([
    stored('alpha', true, { yearMonth: '2026-11' }), stored('beta', true, { teamId: 'alpha' }),
    stored('gamma', true, { deductions: [{ id: 'fee', source: 'auto', origin: 'office_expense', category: '사무실비',
      amount: 10000, officeExpenseRates: { direct: 5000, contract: 10000 } }] })
  ]);
  const rows = await teamSettlementService.getOfficeFees(month, teams);
  expect(rows.map(r => r.status)).toEqual(['error', 'error', 'confirmed']);
  expect(rows[2]).toMatchObject({ total: 10000, adjustment: 0 });
  expect(dailyReportService.getReportsByRange).not.toHaveBeenCalled();
  expect(siteService.getSites).not.toHaveBeenCalled();
});

test('팀이 많아도 30개 단위로 정산을 조회하고 월별 일보는 한 번만 읽는다', async () => {
  const roster = Array.from({ length: 61 }, (_, i) => ({ id: 't' + i, name: '검증' + i })) as Team[];
  const rows = await teamSettlementService.getOfficeFees('2024-02', roster);
  expect(rows).toHaveLength(61);
  expect(getDocs).toHaveBeenCalledTimes(3);
  expect(dailyReportService.getReportsByRange).toHaveBeenCalledTimes(1);
  expect(dailyReportService.getReportsByRange).toHaveBeenCalledWith('2024-02-01', '2024-02-29');
  expect(rows[60]).toMatchObject({ status: 'draft', total: 0 });
});

test('미확정 수기 사무실비를 유지하고 현재 현장에 담당 ID가 있으면 이름보다 우선한다', async () => {
  (getDocs as jest.Mock).mockResolvedValue([stored('alpha', false, {
    deductions: [{ id: 'manual', source: 'manual', origin: 'office_expense', category: '사무실비', amount: 3600 }]
  })]);
  (dailyReportService.getReportsByRange as jest.Mock).mockResolvedValue([
    { siteId: 's', responsibleTeamName: '가상 1팀', siteType: '직영', manDay: 1.5 }
  ]);
  const rows = await teamSettlementService.getOfficeFees(month, teams);
  expect(rows[0]).toMatchObject({ adjustment: 3600, total: 3600 });
  expect(rows[2]).toMatchObject({ directManDay: 1.5, total: 7500 });
});
