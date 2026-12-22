import { httpsCallable } from 'firebase/functions';
import { dailyReportService } from './dailyReportService';
import { dailyReportLogService } from './dailyReportLogService';
import { systemMessageService } from './systemMessageService';
import { usesTeamScopedReads } from './teamScopedReadService';

jest.mock('../utils/swal', () => ({ toast: {} }));
jest.mock('../config/firebase', () => ({ db: {}, functions: {} }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('./teamScopedReadService', () => ({ usesTeamScopedReads: jest.fn() }));
jest.mock('./dailyReportLogService', () => ({ dailyReportLogService: { createLog: jest.fn() } }));
jest.mock('./systemMessageService', () => ({ systemMessageService: { notifyDailyReportEvent: jest.fn() } }));
jest.mock('./siteService', () => ({ siteService: { getSites: async () => [] } }));
jest.mock('./teamService', () => ({ teamService: { getTeams: async () => [] } }));
jest.mock('./companyService', () => ({ companyService: { getCompanies: async () => [] } }));

const date = '2026-11-09';
const row = { date, siteId: 'site', teamId: 'team', workers: [{ name: '가상', workerId: 'w', manDay: 1, status: 'attendance' as const }], totalManDay: 1 };
const loaded = { date, version: 'before', reports: [{ ...row, id: 'a' }, { ...row, id: 'hidden' }] };
const send = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    send.mockReset();
    (httpsCallable as jest.Mock).mockReturnValue(send);
    (usesTeamScopedReads as jest.Mock).mockResolvedValue(false);
    jest.spyOn(dailyReportService, '_updateStats').mockResolvedValue(undefined);
});
afterEach(() => jest.restoreAllMocks());

test('조회 당시 버전과 사용자가 본 원본 ID만 보내고 서버의 누계·이력·알림을 브라우저에서 반복하지 않는다', async () => {
    const after = { date, version: 'next', reports: [loaded.reports[1], { ...row, id: 'new' }] };
    send.mockResolvedValueOnce({ data: loaded }).mockResolvedValueOnce({ data: after });
    const session = await dailyReportService.openEditor(date);
    expect(send).toHaveBeenCalledWith({ action: 'open', date });
    const result = await dailyReportService.replaceReports(session, [row], ['a']);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ date, action: 'replace', version: 'before', deleteIds: ['a'] }));
    expect(result.version).toBe('next');
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
    expect(systemMessageService.notifyDailyReportEvent).not.toHaveBeenCalled();
});

test('응답 유실이나 누계 조건 오류는 재전송 없이 상태 확인을 안내한다', async () => {
    send.mockRejectedValueOnce(new Error('timeout'));
    await expect(dailyReportService.replaceReports(loaded, [row], ['a'])).rejects.toThrow(/다시 조회/);
    send.mockRejectedValueOnce(Object.assign(new Error('누계 대상 없음'), { code: 'functions/failed-precondition' }));
    await expect(dailyReportService.replaceReports(loaded, [row], ['a'])).rejects.toThrow('누계 대상 없음');
    expect(send).toHaveBeenCalledTimes(2);
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
    expect(systemMessageService.notifyDailyReportEvent).not.toHaveBeenCalled();
});

test('저장 실패나 충돌은 누계·이력 처리나 기존 삭제로 이어지지 않는다', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('transaction rejected'), { code: 'functions/aborted' }));
    await expect(dailyReportService.replaceReports(loaded, [row], ['a'])).rejects.toThrow(/다시 조회/);
    expect(send).toHaveBeenCalledTimes(1);
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
});

test('팀 제한 계정의 조회는 기존 범위에 남으며 저장 권한을 발급하지 않는다', async () => {
    (usesTeamScopedReads as jest.Mock).mockResolvedValue(true);
    jest.spyOn(dailyReportService, 'getReports').mockResolvedValue(loaded.reports);
    const session = await dailyReportService.openEditor(date);
    expect(session.version).toBe('');
    await expect(dailyReportService.replaceReports(session, [row], ['a'])).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
});

test('원본에 없던 ID나 다른 날짜를 넣으면 저장 요청 전 거절한다', async () => {
    await expect(dailyReportService.replaceReports(loaded, [row], ['missing'])).rejects.toThrow();
    await expect(dailyReportService.replaceReports(loaded, [{ ...row, date: '2026-11-10' }], ['a'])).rejects.toThrow();
    expect(send).not.toHaveBeenCalled();
});
