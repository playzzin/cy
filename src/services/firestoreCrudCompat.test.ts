import { deleteDoc, doc, getDoc, getDocs, runTransaction, setDoc } from 'firebase/firestore';
import { createDailyReport, deleteDailyReport, getDailyReport, getWorker, listAllDailyReports, listAllWorkers, updateDailyReport } from './firestoreCrudCompat';
import { getTeamScopedRows } from './teamScopedReadService';
import { dailyReportService } from './dailyReportService';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    doc: jest.fn(), collection: jest.fn(), getDoc: jest.fn(), getDocs: jest.fn(),
    setDoc: jest.fn(), deleteDoc: jest.fn(), runTransaction: jest.fn(),
}));
jest.mock('./teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('./dailyReportService', () => ({ dailyReportService: {
    getReport: jest.fn(), updateReport: jest.fn(), deleteReport: jest.fn(),
} }));

const original = { id: 'original', teamId: 'team', siteId: 'site', date: '2026-01-02', workers: [] };

beforeEach(() => {
    jest.clearAllMocks();
    (dailyReportService.getReport as jest.Mock).mockResolvedValue(original);
});

test('일보 목록과 단건 조회만 본문 ID보다 실제 문서 ID를 우선한다', async () => {
    const snapshot = { id: 'real-document', exists: () => true, data: () => ({ id: 'stored-id', name: 'fixture' }) };
    (getTeamScopedRows as jest.Mock).mockResolvedValue(null);
    (getDocs as jest.Mock).mockResolvedValue({ docs: [snapshot] });
    (getDoc as jest.Mock).mockResolvedValue(snapshot);
    expect((await listAllDailyReports()).data.dailyReports).toEqual([{ id: snapshot.id, name: 'fixture' }]);
    expect((await getDailyReport({ id: snapshot.id })).data.dailyReport.id).toBe(snapshot.id);
    expect((await listAllWorkers()).data.workers).toEqual([snapshot.data()]);
    expect((await getWorker({ id: snapshot.id })).data.worker.id).toBe('stored-id');
});

test('문서 ID가 없는 신규 생성은 새 ID로만 삽입한다', async () => {
    (doc as jest.Mock).mockImplementation((_db, collection, id) => ({ collection, id }));
    const transaction = { get: jest.fn().mockResolvedValue({ exists: () => false }), set: jest.fn() };
    (runTransaction as jest.Mock).mockImplementationOnce((_db, action) => action(transaction));
    const result = await createDailyReport({ ...original, id: undefined });
    const id = result.data.dailyReport_insert.id;
    expect(id).toBeTruthy();
    expect(transaction.set).toHaveBeenCalledWith({ collection: 'daily_reports', id }, expect.objectContaining({ date: original.date }));
    expect(setDoc).not.toHaveBeenCalled();
});

test('호환 경로의 직접 수정·삭제도 원본 검증을 거친다', async () => {
    const { id } = original;
    await expect(updateDailyReport(undefined, { id, weather: '맑음' })).resolves.toEqual({ data: { dailyReport_update: { id } } });
    expect(dailyReportService.updateReport).toHaveBeenCalledWith(id, { weather: '맑음' }, original);
    await expect(deleteDailyReport({ id })).resolves.toEqual({ data: { dailyReport_delete: { id } } });
    expect(dailyReportService.deleteReport).toHaveBeenCalledWith(id, original);
    expect(setDoc).not.toHaveBeenCalled();
    expect(deleteDoc).not.toHaveBeenCalled();
});

test('사라진 일보를 수정하면 기존과 같이 null을 반환하고 생성하지 않는다', async () => {
    (dailyReportService.getReport as jest.Mock).mockResolvedValueOnce(null);
    await expect(updateDailyReport(original)).resolves.toEqual({ data: { dailyReport_update: null } });
    expect(dailyReportService.updateReport).not.toHaveBeenCalled();
    expect(runTransaction).not.toHaveBeenCalled();
    expect(setDoc).not.toHaveBeenCalled();
});
