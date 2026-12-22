import { act, renderHook } from '@testing-library/react';
import { dailyReportService, type DailyReportEditSession } from '../../services/dailyReportService';
import { editorWeather, useDailyReportEditor } from './useDailyReportEditor';

jest.mock('../../services/dailyReportService', () => ({ dailyReportService: { replaceReports: jest.fn() } }));
const replaceReports = dailyReportService.replaceReports as jest.Mock;
const date = '2026-09-01';
const session = {
    date, version: 'v1', reports: [{ date, id: 'visible' }, { date, id: 'hidden' }],
} as DailyReportEditSession;
const createEditor = () => renderHook((day) => useDailyReportEditor(day), { initialProps: date });

beforeEach(() => { replaceReports.mockReset(); });

test('날씨가 서로 다른 현장의 보드 저장은 각 원본을 유지하고 한 팀으로 합쳐질 때는 임의 선택하지 않는다', async () => {
    const { result } = createEditor();
    const rows = ['a', 'b'].map(siteId => ({ date, siteId, teamId: 'team', workers: [], totalManDay: 0 }));
    const reports = rows.map((row, i) => ({ ...row, id: row.siteId, weather: i ? '눈' : '비' }));
    const input = { ...session, reports };
    expect(editorWeather(reports)).toBe('');
    act(() => result.current.beginLoad().accept(input, ['a', 'b']));
    replaceReports.mockResolvedValueOnce(input);
    await act(async () => { await result.current.replace(rows); });
    expect(replaceReports.mock.calls[0][1].map((row: { weather: string }) => row.weather)).toEqual(['비', '눈']);
    const merged = { ...input, reports: [reports[0], { ...reports[1], siteId: 'a' }] };
    act(() => result.current.beginLoad().accept(merged, ['a', 'b']));
    await expect(result.current.replace([rows[0]])).rejects.toThrow(/날씨/);
    expect(replaceReports).toHaveBeenCalledTimes(1);
});

test('로딩·읽기 전용·조회 실패 후에는 이전 일보를 저장할 수 없다', async () => {
    const { result } = createEditor();
    expect(result.current.canSave).toBe(false);
    act(() => result.current.beginLoad().accept({ ...session, version: '' }, ['visible']));
    expect(result.current.canSave).toBe(false);
    act(() => result.current.beginLoad().accept(session, ['visible']));
    const staleSave = result.current.replace;
    expect(result.current.canSave).toBe(true);
    act(() => { result.current.beginLoad(); });
    expect(result.current.canSave).toBe(false);
    await expect(staleSave([])).resolves.toBe(false);
    await expect(result.current.replace([])).resolves.toBe(false);
    expect(replaceReports).not.toHaveBeenCalled();
});

test('A → B → A 날짜 이동 후에는 최초 요청의 응답을 무시한다', async () => {
    const { result, rerender } = createEditor();
    const first = result.current.beginLoad();
    rerender('2026-09-02');
    rerender(date);
    expect(first.isCurrent()).toBe(false);
    act(() => first.accept(session, ['visible']));
    expect(result.current.canSave).toBe(false);
    expect(() => result.current.beginLoad().accept({ ...session, date: '2026-09-02' }, ['visible'])).toThrow();
    expect(result.current.canSave).toBe(false);
});

test('중복 클릭과 저장 도중 바뀐 날짜에 대한 완료 응답을 무시한다', async () => {
    let finish!: (value: DailyReportEditSession) => void;
    replaceReports.mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { result, rerender } = createEditor();
    act(() => result.current.beginLoad().accept(session, ['visible']));
    const pending = result.current.replace([]);
    await expect(result.current.replace([])).resolves.toBe(false);
    expect(replaceReports).toHaveBeenCalledTimes(1);
    rerender('2026-09-02');
    finish({ ...session, version: 'v2', reports: [session.reports[1]] });
    await expect(pending).resolves.toBe(false);
    expect(result.current.canSave).toBe(false);
});

test('표시할 수 없던 일보와 현장 및 작업자가 겹치면 중복 저장하지 않는다', async () => {
    const { result } = createEditor();
    const report = {
        date, siteId: 'site_a', teamId: 'team_a',
        workers: [{ workerId: 'worker_a', name: '검증작업자', manDay: 1 }],
    };
    const hidden = { ...report, id: 'hidden', totalManDay: 1, workers: [{ ...report.workers[0], status: 'half' as const }] };
    act(() => result.current.beginLoad().accept({ ...session, reports: [hidden] }, []));
    await expect(result.current.replace([report])).rejects.toThrow('중복');
    expect(replaceReports).not.toHaveBeenCalled();
});

test('저장 응답에서 보존 대상이 사라지면 다음 저장을 차단한다', async () => {
    replaceReports.mockResolvedValueOnce({ date, version: 'v2', reports: [] });
    const { result } = createEditor();
    act(() => result.current.beginLoad().accept(session, ['visible']));
    await act(async () => {
        await expect(result.current.replace([])).rejects.toThrow('다시 불러오세요');
    });
    expect(result.current.canSave).toBe(false);
});

test('같은 현장에 개인 ID가 비어 있는 협력사 두 팀은 정식 팀 ID로 구분한다', async () => {
    const { result } = createEditor();
    const teamReport = (teamId: string) => ({
        date, siteId: 'site_a', teamId, totalManDay: 1,
        workers: [{ workerId: '', role: '팀', teamId, name: teamId, manDay: 1, status: 'attendance' as const }],
    });
    const hidden = { ...teamReport('old_partner'), id: 'hidden' };
    const next = teamReport('new_partner');
    act(() => result.current.beginLoad().accept({ ...session, reports: [hidden] }, []));
    await expect(result.current.replace([teamReport('old_partner')])).rejects.toThrow('중복');
    replaceReports.mockResolvedValueOnce({ ...session, version: 'v2', reports: [hidden, { ...next, id: 'new' }] });
    await act(async () => {
        await expect(result.current.replace([next])).resolves.toBe(true);
    });
    expect(replaceReports).toHaveBeenCalledWith(expect.any(Object), [next], []);
});

test('서버가 충돌로 거절하면 성공 처리하지 않는다', async () => {
    replaceReports.mockRejectedValueOnce(new Error('다시 불러오세요'));
    const { result } = createEditor();
    act(() => result.current.beginLoad().accept(session, ['visible']));
    await expect(result.current.replace([])).rejects.toThrow('다시 불러오세요');
    expect(replaceReports).toHaveBeenCalledWith(session, [], ['visible']);
});
