import { deleteDoc, doc, getDoc, runTransaction, setDoc, writeBatch } from 'firebase/firestore';
import { fetchCollectionData, fetchCollectionSample, getCollectionCapabilities, resetCollection, restoreBatchData } from './backupService';
import { dailyReportService } from './dailyReportService';
import { getTeamScopedRows } from './teamScopedReadService';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(), getDoc: jest.fn(), deleteDoc: jest.fn(), setDoc: jest.fn(), writeBatch: jest.fn(), runTransaction: jest.fn(),
}));
jest.mock('./teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('./dailyReportService', () => ({ dailyReportService: {
    getReport: jest.fn(), getAllReports: jest.fn(), updateReport: jest.fn(), deleteReports: jest.fn(),
} }));
jest.mock('exceljs', () => ({}));
jest.mock('xlsx', () => ({}));
jest.mock('file-saver', () => ({}));

const worker = { name: '검증작업자', workerId: 'worker', manDay: 1 };
const original = { id: 'report', teamId: 'team', siteId: 'site', date: '2026-01-12', workers: [worker] };
const fetchReport = dailyReportService.getReport as jest.Mock;
const update = dailyReportService.updateReport as jest.Mock;
const remove = dailyReportService.deleteReports as jest.Mock;

beforeEach(() => {
    jest.clearAllMocks();
    (doc as jest.Mock).mockImplementation((_db, collection, id) => ({ collection, id }));
    jest.spyOn(console, 'log').mockImplementation(() => undefined);
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

function mockCreateTransaction(exists: boolean) {
    const transaction = { get: jest.fn().mockResolvedValue({ exists: () => exists }), set: jest.fn() };
    (runTransaction as jest.Mock).mockImplementationOnce((_db, action) => action(transaction));
    return transaction;
}

test('일보 백업은 1,000건을 넘겨도 조회 순서와 마지막 원본을 유지하고 미리보기만 제한한다', async () => {
    const reports = Array.from({ length: 1001 }, (_, i) => ({ ...original, id: `report-${1001 - i}` }));
    (getTeamScopedRows as jest.Mock).mockResolvedValueOnce(reports).mockResolvedValueOnce(reports);
    await expect(fetchCollectionData('daily_reports')).resolves.toEqual(reports);
    expect(getTeamScopedRows).toHaveBeenCalledTimes(1);
    await expect(fetchCollectionSample('daily_reports', 3)).resolves.toEqual(reports.slice(0, 3));
});

test('일보 초기화는 관리 화면에서 사용할 수 있으며 조회한 모든 원본을 묶음별로 삭제한다', async () => {
    expect(getCollectionCapabilities('daily_reports')).toMatchObject({
        canRestore: true, canReset: true, canUpsert: true, canResetViaFirestore: false,
    });
    const reports = Array.from({ length: 101 }, (_, i) => ({ ...original, id: `report-${i}` }));
    (dailyReportService.getAllReports as jest.Mock).mockResolvedValueOnce(reports);
    await expect(resetCollection('daily_reports')).resolves.toBe(101);
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove).toHaveBeenNthCalledWith(1, reports.slice(0, 100).map(r => r.id), reports.slice(0, 100));
    expect(remove).toHaveBeenNthCalledWith(2, [reports[100].id], [reports[100]]);
    expect(deleteDoc).not.toHaveBeenCalled();
    expect(writeBatch).not.toHaveBeenCalled();
});

test('일보 삭제 거부를 성공으로 계산하거나 직접 삭제로 재시도하지 않는다', async () => {
    (dailyReportService.getAllReports as jest.Mock).mockResolvedValueOnce([original]);
    remove.mockRejectedValueOnce(new Error('가상 삭제 충돌'));
    await expect(resetCollection('daily_reports')).rejects.toThrow('가상 삭제 충돌');
    expect(deleteDoc).not.toHaveBeenCalled();
    expect(writeBatch).not.toHaveBeenCalled();
});

test('기초자료 초기화는 기존 컬렉션의 삭제 경로를 유지한다', async () => {
    (getTeamScopedRows as jest.Mock).mockResolvedValueOnce([{ id: 'worker' }]);
    await expect(resetCollection('workers')).resolves.toBe(1);
    expect(deleteDoc).toHaveBeenCalledWith({ collection: 'workers', id: 'worker' });
    expect(dailyReportService.getAllReports).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
});

test('기초자료 복구는 기존 문서의 병합 경로를 유지한다', async () => {
    (getDoc as jest.Mock).mockResolvedValueOnce({ exists: () => true });
    const result = await restoreBatchData('workers', [{ id: 'worker', name: '검증작업자' }]);
    expect(result.success).toBe(1);
    expect(setDoc).toHaveBeenCalledWith(
        { collection: 'workers', id: 'worker' }, expect.objectContaining({ name: '검증작업자' }), { merge: true }
    );
    expect(update).not.toHaveBeenCalled();
});

test('엑셀의 작업자 목록을 배열로 복원하고 기존 일보 원본과 수정 필드만 전달한다', async () => {
    const progress = jest.fn();
    const rows = [{ ...worker, manDay: 1.5 }];
    fetchReport.mockResolvedValueOnce(original);
    const result = await restoreBatchData('daily_reports', [{
        ID: original.id, weather: '맑음', workers: JSON.stringify(rows), createdAt: 'old', updatedAt: 'old',
    }], progress);
    expect(result).toEqual({ total: 1, success: 1, failed: 0, errors: [] });
    expect(progress).toHaveBeenCalledWith(1, 1);
    expect(update).toHaveBeenCalledWith(original.id, { weather: '맑음', workers: rows }, original);
    expect(update.mock.calls[0][2]).toBe(original);
    expect(runTransaction).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});

test('부분 복구 시 누락된 작업자 열은 비우지 않는다', async () => {
    fetchReport.mockResolvedValueOnce(original);
    await restoreBatchData('daily_reports', [{ id: original.id, workContent: '검증 변경' }]);
    expect(update).toHaveBeenCalledWith(original.id, { workContent: '검증 변경' }, original);
});

test.each(['functions/aborted', 'functions/not-found', 'functions/permission-denied'])(
    '원본 확인 후 수정 오류(%s)는 신규 생성으로 바꾸지 않는다', async code => {
        fetchReport.mockResolvedValueOnce(original);
        update.mockRejectedValueOnce(Object.assign(new Error('가상 변경 충돌'), { code }));
        const result = await restoreBatchData('daily_reports', [original]);
        expect(result).toMatchObject({ failed: 1, success: 0, errors: [{ id: original.id, error: '가상 변경 충돌' }] });
        expect(runTransaction).not.toHaveBeenCalled();
        expect(setDoc).not.toHaveBeenCalled();
    }
);

test('원본을 읽지 못하면 복구를 실패로 기록하고 생성하지 않는다', async () => {
    fetchReport.mockRejectedValueOnce(new Error('가상 조회 실패'));
    const result = await restoreBatchData('daily_reports', [original]);
    expect(result.failed).toBe(1);
    expect(update).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});

test('새 일보는 백업 문서 ID로 생성하며 작업자 배열과 생성일을 유지한다', async () => {
    const transaction = mockCreateTransaction(false);
    fetchReport.mockResolvedValueOnce(null);
    const result = await restoreBatchData('daily_reports', [{ ...original, workers: JSON.stringify([worker]), createdAt: '2026-01-03' }]);
    expect(result.success).toBe(1);
    const ref = { collection: 'daily_reports', id: original.id };
    expect(transaction.get).toHaveBeenCalledWith(ref);
    expect(transaction.set).toHaveBeenCalledWith(ref, {
        workers: [worker], createdAt: '2026-01-03', updatedAt: expect.any(String),
        date: original.date, siteId: original.siteId, teamId: original.teamId,
    });
    expect(update).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});

test('조회 직후 같은 ID가 생성되면 복구 중 새 일보를 덮어쓰지 않는다', async () => {
    const transaction = mockCreateTransaction(true);
    fetchReport.mockResolvedValueOnce(null);
    const result = await restoreBatchData('daily_reports', [original]);
    expect(result).toMatchObject({ failed: 1, success: 0 });
    expect(transaction.set).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});

test.each(['{', '{}', '[null]'])('손상된 작업자 목록(%s)은 변경 전에 거부한다', async workers => {
    const result = await restoreBatchData('daily_reports', [{ ...original, workers }]);
    expect(result.failed).toBe(1);
    expect(update).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});
