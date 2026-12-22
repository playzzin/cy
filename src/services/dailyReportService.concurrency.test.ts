import { httpsCallable } from 'firebase/functions';
import { getDocs } from 'firebase/firestore';
import { getTeamScopedRows } from './teamScopedReadService';
import { dailyReportService } from './dailyReportService';
import { dailyReportLogService } from './dailyReportLogService';
import { systemMessageService } from './systemMessageService';

jest.mock('../config/firebase', () => ({ db: {}, functions: {} }));
jest.mock('firebase/functions', () => ({ httpsCallable: jest.fn() }));
jest.mock('firebase/firestore', () => ({ collection: jest.fn(), getDocs: jest.fn() }));
jest.mock('./dailyReportFirestoreService', () => ({ dailyReportFirestoreService: {} }));
jest.mock('./teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('./dailyReportLogService', () => ({ dailyReportLogService: { createLog: jest.fn() } }));
jest.mock('./systemMessageService', () => ({ systemMessageService: { notifyDailyReportEvent: jest.fn() } }));

let stored: any;
let version: number;
let attempts: number;
const clone = (value: any) => JSON.parse(JSON.stringify(value));
const send = jest.fn();

beforeEach(() => {
    jest.clearAllMocks();
    stored = { id: 'report', date: '2026-09-29', teamId: 'team', siteId: 'site', totalManDay: 2,
        workers: [{ workerId: 'a', name: '테스트 A', manDay: 1, unitPrice: 100 }, { workerId: 'b', name: '테스트 B', manDay: 1, unitPrice: 100 }] };
    version = 0;
    attempts = 0;
    jest.spyOn(dailyReportService, '_updateStats').mockResolvedValue(undefined);
    (httpsCallable as jest.Mock).mockReturnValue(send);
    // Isolate the optimistic retry protocol. Real server writes run in the
    // companion loopback Firestore test, including the history and recipients.
    send.mockReset().mockImplementation(async request => {
        if (request.action === 'inspect') {
            return { data: { records: [{ id: 'report', version: stored ? String(version) : null, report: clone(stored) }] } };
        }
        attempts++;
        const [edit] = request.edits;
        if (edit.version !== String(version)) throw Object.assign(new Error('conflict'), { code: 'functions/aborted' });
        version++;
        if (edit.delete) stored = null;
        else {
            Object.assign(stored, edit.updates);
            if (edit.rows) {
                stored.workers = edit.rows.map((row: any) => ({ ...stored.workers[row.index], ...row.values }));
                stored.totalManDay = stored.workers.reduce((sum: number, w: any) => sum + w.manDay, 0);
                stored.totalAmount = stored.workers.reduce((sum: number, w: any) => sum + w.manDay * w.unitPrice, 0);
            }
        }
        return { data: { changedIds: ['report'], deletedIds: stored ? [] : ['report'], reports: stored ? [clone(stored)] : [] } };
    });
});

afterEach(() => jest.restoreAllMocks());

test('서로 다른 행 동시 저장 시 변경과 합계를 모두 보존하고 서버 커밋만 수행한다', async () => {
    await Promise.all([
        dailyReportService.updateWorkerInReport('report', 'a', { manDay: 2 }, 0),
        dailyReportService.updateWorkerInReport('report', 'b', { manDay: 3 }, 1),
    ]);
    expect(stored.workers.map((worker: any) => worker.manDay)).toEqual([2, 3]);
    expect(stored.totalManDay).toBe(5);
    expect(stored.totalAmount).toBe(500);
    expect(attempts).toBeGreaterThan(2);
    expect(version).toBe(2);
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
});

test('일괄 수정과 행 수정이 겹쳐도 서로의 변경을 보존한다', async () => {
    const [bulk] = await Promise.all([
        dailyReportService.bulkUpdateWorkersInReports([{ reportId: 'report', workerId: 'a', workerIndex: 0, updates: { manDay: 2 } }]),
        dailyReportService.updateWorkerInReport('report', 'b', { manDay: 3 }, 1),
    ]);
    expect(stored.workers.map((worker: any) => worker.manDay)).toEqual([2, 3]);
    expect(bulk).toEqual({ updatedReportCount: 1, updatedWorkerCount: 1 });
});

test('헤더 변경과 작업자 수정이 겹쳐도 둘 다 보존한다', async () => {
    await Promise.all([
        dailyReportService.updateReport('report', { siteManagerName: '테스트 관리자' }),
        dailyReportService.updateWorkerInReport('report', 'b', { manDay: 3 }, 1),
    ]);
    expect(stored.siteManagerName).toBe('테스트 관리자');
    expect(stored.workers[1].manDay).toBe(3);
});

test('삭제 도중 다른 행이 갱신되면 최신 데이터를 기준으로 삭제한다', async () => {
    await Promise.all([
        dailyReportService.updateWorkerInReport('report', 'b', { manDay: 3 }, 1),
        dailyReportService.deleteWorkersFromReports([{ reportId: 'report', workerId: 'a', workerIndex: 0 }]),
    ]);
    expect(stored.workers.map((worker: any) => [worker.workerId, worker.manDay])).toEqual([['b', 3]]);
    expect(stored.totalManDay).toBe(3);
});

test('잘못된 공수와 다른 작업자로 바뀐 행은 커밋하지 않는다', async () => {
    await expect(dailyReportService.updateWorkerInReport('report', 'a', { manDay: -1 }, 0)).rejects.toThrow('Invalid manDay');
    await expect(dailyReportService.updateWorkerInReport('report', 'a', { manDay: 2 }, 1)).rejects.toThrow('no longer matches');
    expect(version).toBe(0);
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('마지막 작업자를 삭제할 때만 일보를 삭제한다', async () => {
    const result = await dailyReportService.deleteWorkersFromReports([
        { reportId: 'report', workerId: 'a', workerIndex: 0 },
        { reportId: 'report', workerId: 'b', workerIndex: 1 },
    ]);
    expect(stored).toBeNull();
    expect(result).toEqual({ deletedReportCount: 1, updatedReportCount: 0, deletedWorkerCount: 2 });
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('같은 행 동시 저장은 한 건만 반영하고 다른 창의 수정은 덮어쓰지 않는다', async () => {
    const results = await Promise.allSettled([2, 3].map(manDay =>
        dailyReportService.updateWorkerInReport('report', 'a', { manDay }, 0)));
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(version).toBe(1);
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
    expect(systemMessageService.notifyDailyReportEvent).not.toHaveBeenCalled();
});

test('원본 변경 또는 빈 일보에 작업자 추가 시 삭제 요청 전 중단한다', async () => {
    const original = clone(stored);
    stored.workers[0].manDay = 2;
    await expect(dailyReportService.deleteReports(['report'], [original])).rejects.toThrow(/다시 조회/);
    await expect(dailyReportService.applyReportEdits({ emptyReportIds: ['report'] })).rejects.toThrow(/다시 조회/);
    expect(attempts).toBe(0);
});

test('응답 단절은 재전송하지 않고 재조회를 안내한다', async () => {
    send.mockResolvedValueOnce({ data: { records: [{ id: 'report', report: clone(stored), version: '0' }] } })
        .mockRejectedValueOnce(new Error('lost response'));
    await expect(dailyReportService.removeWorkerFromReport('report', 'a', 0)).rejects.toThrow(/다시 조회/);
    expect(send).toHaveBeenCalledTimes(2);
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
    expect(dailyReportLogService.createLog).not.toHaveBeenCalled();
    expect(systemMessageService.notifyDailyReportEvent).not.toHaveBeenCalled();
});

test('무관한 메모를 고쳐도 미지정 단가를 0원으로 만들지 않는다', async () => {
    delete stored.workers[0].unitPrice;
    await dailyReportService.updateWorkerInReport('report', 'a', { workContent: '메모' }, 0);
    expect(stored.workers[0].workContent).toBe('메모');
    expect(stored.workers[0]).not.toHaveProperty('unitPrice');
});

test('일괄 요청 내 중복 및 모순된 대상을 거절한다', async () => {
    const target = { reportId: 'report', workerIndex: 0, workerId: 'a' };
    await expect(dailyReportService.deleteWorkersFromReports([target, target])).rejects.toThrow(/Duplicate/);
    await expect(dailyReportService.applyReportEdits({ workerDeletes: [target], deleteIds: ['report'] })).rejects.toThrow();
    expect(attempts).toBe(0);
});

test('복구 시 없는 문서만 신규 생성 대상으로 구별한다', async () => {
    stored = null;
    await expect(dailyReportService.updateReport('report', { weather: '눈' })).rejects.toMatchObject({ code: 'functions/not-found' });
    await dailyReportService.deleteReports(['report', 'report']);
    expect(attempts).toBe(0);
});

test('관리 화면의 삭제 대상은 문서 본문에 남은 과거 ID 대신 실제 문서 ID를 사용한다', async () => {
    (getTeamScopedRows as jest.Mock).mockResolvedValueOnce(null);
    (getDocs as jest.Mock).mockResolvedValueOnce({ docs: [{ id: 'report', data: () => ({ ...stored, id: 'stale' }) }] });
    const reports = await dailyReportService.getAllReports();
    expect(reports[0].id).toBe('report');
    await expect(dailyReportService.deleteReports(['report', ''])).rejects.toThrow(/ID/);
    expect(send).not.toHaveBeenCalled();
    await dailyReportService.deleteReports(['report'], reports);
    expect(stored).toBeNull();
});

test('동일한 내용의 재생성·수정은 삭제를 막고 원본의 밀리초 표기 차이는 허용한다', async () => {
    const original = { ...clone(stored), createdAt: { toMillis: () => 200.1 }, updatedAt: { toMillis: () => 500.2 } };
    stored.createdAt = 201;
    stored.updatedAt = 500;
    await expect(dailyReportService.deleteReport('report', original)).rejects.toThrow(/다시 조회/);
    stored.createdAt = 200;
    stored.updatedAt = 501;
    await expect(dailyReportService.deleteReport('report', original)).rejects.toThrow(/다시 조회/);
    expect(attempts).toBe(0);
    stored.updatedAt = 500;
    await dailyReportService.deleteReport('report', original);
    expect(stored).toBeNull();
});

test('화면 원본이 빠졌거나 요청과 다른 일보를 가리키면 삭제하지 않는다', async () => {
    const deletion = { workerDeletes: [{ reportId: 'report', workerId: 'a', workerIndex: 0 }] };
    await expect(dailyReportService.applyReportEdits({ ...deletion, originals: [] })).rejects.toThrow(/다시 조회/);
    await expect(dailyReportService.applyReportEdits({ ...deletion,
        originals: [{ reportId: 'report', originalReport: { ...stored, id: 'wrong' } } as any],
    })).rejects.toThrow(/다시 조회/);
    await expect(dailyReportService.deleteReports(['report','other'], [clone(stored)])).rejects.toThrow(/다시 조회/);
    expect(send).not.toHaveBeenCalled();
});

test('같은 일보의 미저장 초안이 있을 때 다른 행이 바뀌면 저장 전 멈춘다', async () => {
    const originalReport = clone(stored);
    stored.workers[1].workerTeamId = 'another-team';
    const request = { workerUpdates: [{ reportId: 'report', workerId: 'a', workerIndex: 0, updates: { manDay: 2 } }],
        originals: [{ reportId: 'report', originalReport } as any] };
    await expect(dailyReportService.applyReportEdits({ ...request, strictOriginalIds: ['report'] })).rejects.toThrow(/다시 조회/);
    expect(attempts).toBe(0);
    await dailyReportService.applyReportEdits(request);
    expect(stored.workers[1].workerTeamId).toBe('another-team');
    expect(stored.workers[0].manDay).toBe(2);
});

test('서버 함수 미배포는 문서 부재로 간주하지 않고 복구용 신규 등록을 중단한다', async () => {
    send.mockRejectedValueOnce(Object.assign(new Error('function missing'), { code: 'functions/not-found' }));
    await expect(dailyReportService.updateReport('report', { weather: '눈' })).rejects.toThrow(/다시 조회/);
    expect(send).toHaveBeenCalledTimes(1);
});

test('삭제 결과에 변경 문서가 오면 재전송하지 않고 원본을 다시 확인한다', async () => {
    send.mockResolvedValueOnce({ data: { records: [{ id: 'report', version: '1', report: null }] } })
        .mockResolvedValueOnce({ data: { reports: [clone(stored)], deletedIds: [], changedIds: [] } });
    await expect(dailyReportService.deleteReport('report')).rejects.toThrow(/다시 조회/);
    expect(send).toHaveBeenCalledTimes(2);
});
