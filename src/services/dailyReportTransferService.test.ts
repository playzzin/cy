import { getDocs, runTransaction, writeBatch } from 'firebase/firestore';
import { utils } from 'xlsx';
import { dailyReportService, type DailyReport } from './dailyReportService';
import { dailyReportTransferService } from './dailyReportTransferService';
import { deleteDailyReportBatches } from './deleteDailyReportBatches';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('firebase/firestore', () => ({
    collection: (_db: unknown, name: string) => name,
    doc: (_db: unknown, name: string, id: string) => ({ name, id }),
    query: (name: string) => name, limit: jest.fn(),
    getDocs: jest.fn(), writeBatch: jest.fn(), runTransaction: jest.fn(),
}));
jest.mock('./dailyReportService', () => ({
    dailyReportService: { getAllReports: jest.fn(), getReports: jest.fn(), updateReport: jest.fn(),
        deleteReports: jest.fn(), _updateStats: jest.fn() },
}));
jest.mock('xlsx', () => ({ read: () => ({ SheetNames: ['daily_reports'], Sheets: { daily_reports: {} } }),
    utils: { sheet_to_json: jest.fn() } }));

const existing: DailyReport = { id: 'doc-a', siteId: 'site', teamId: 'team', date: '2026-12-19',
    workers: [{ workerId: 'a', name: '가상 작업자', status: 'attendance', manDay: 1 }], totalManDay: 1 };
const sheet = utils.sheet_to_json as jest.Mock;
const file = { arrayBuffer: async () => new ArrayBuffer(0) } as File;
const fetchReports = dailyReportService.getAllReports as jest.Mock;
const remove = dailyReportService.deleteReports as jest.Mock;

beforeEach(() => {
    jest.resetAllMocks();
    fetchReports.mockResolvedValue([existing]);
    (getDocs as jest.Mock).mockResolvedValue({ empty: true });
});

test('통합 초기화는 일보를 먼저 원본과 함께 삭제하고 이전 상세 행을 정리한다', async () => {
    const batch = { delete: jest.fn(), commit: jest.fn() };
    (writeBatch as jest.Mock).mockReturnValue(batch);
    (getDocs as jest.Mock).mockResolvedValueOnce({ empty: false, docs: [{ ref: 'legacy' }], size: 1 });
    await expect(dailyReportTransferService.resetDb()).resolves.toEqual({ reports: 1, legacyRows: 1 });
    expect(remove).toHaveBeenCalledWith(['doc-a'], [existing]);
    expect(getDocs).toHaveBeenCalledWith('daily_report_workers');
    expect(batch.delete).toHaveBeenCalledWith('legacy');
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('두 번째 묶음 충돌 시 이후 일보와 이전 상세 행을 삭제하지 않는다', async () => {
    const rows = Array.from({ length: 201 }, (_, i) => ({ ...existing, id: 'doc-' + i }));
    fetchReports.mockResolvedValue(rows);
    remove.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('충돌'));
    await expect(dailyReportTransferService.resetDb()).rejects.toThrow('충돌');
    expect(remove).toHaveBeenCalledTimes(2);
    expect(remove.mock.calls[1][1]).toEqual(rows.slice(100, 200));
    expect(getDocs).not.toHaveBeenCalled();
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('잘못된 ID는 첫 묶음 전에 차단하고 진척도는 성공한 묶음까지만 표시한다', async () => {
    const rows = Array.from({ length: 101 }, (_, i) => ({ ...existing, id: 'doc-' + i }));
    const progress = jest.fn();
    for (const id of ['doc-0', undefined, 'bad/id']) {
        await expect(deleteDailyReportBatches([...rows, { ...existing, id }], progress)).rejects.toThrow('ID');
    }
    expect(remove).not.toHaveBeenCalled();
    expect(progress).not.toHaveBeenCalled();
    await expect(deleteDailyReportBatches(rows, progress)).resolves.toBe(101);
    expect(progress.mock.calls).toEqual([[100, 101], [101, 101]]);
});

test('기존 일보 DB 수정은 원본을 전달하고 개인 ID가 비어 있는 협력사 팀과 미지정 단가를 유지한다', async () => {
    const team = { workerId: '', role: '팀', teamId: 'team', name: '등록팀', manDay: 2, unitPrice: 40000 };
    sheet.mockReturnValue([{ ...existing, workers: JSON.stringify([...existing.workers, team]) }]);
    await expect(dailyReportTransferService.importDbFromExcel(file)).resolves.toMatchObject({ updated: 1, created: 0 });
    expect(dailyReportService.updateReport).toHaveBeenCalledWith('doc-a', expect.objectContaining({
        workers: [expect.objectContaining({ workerId: 'a', unitPrice: undefined }), expect.objectContaining(team)],
        totalAmount: 80000,
    }), existing);
    expect(runTransaction).not.toHaveBeenCalled();
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('손상된 작업자 내역과 충돌은 덮어쓰기 또는 새 문서 등록으로 이어지지 않는다', async () => {
    sheet.mockReturnValueOnce([{ ...existing, workers: '[broken' }])
        .mockReturnValueOnce([{ ...existing, workers: [{ workerId: '', name: '미확인' }] }])
        .mockReturnValueOnce([existing]);
    await expect(dailyReportTransferService.importDbFromExcel(file)).rejects.toThrow('작업자');
    await expect(dailyReportTransferService.importDbFromExcel(file)).rejects.toThrow('작업자');
    expect(dailyReportService.updateReport).not.toHaveBeenCalled();
    (dailyReportService.updateReport as jest.Mock).mockRejectedValue(new Error('충돌'));
    await expect(dailyReportTransferService.importDbFromExcel(file)).rejects.toThrow('충돌');
    expect(runTransaction).not.toHaveBeenCalled();
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
});

test('조회 직후 같은 일보 ID가 생기면 신규 업로드가 기존 문서를 덮지 않는다', async () => {
    fetchReports.mockResolvedValue([]);
    sheet.mockReturnValue([existing]);
    const tx = { get: jest.fn(), set: jest.fn() };
    (runTransaction as jest.Mock).mockImplementation((_db, fn) => fn(tx));
    tx.get.mockResolvedValueOnce({ exists: () => true }).mockResolvedValueOnce({ exists: () => false });
    await expect(dailyReportTransferService.importDbFromExcel(file)).rejects.toThrow('다시 조회');
    expect(tx.set).not.toHaveBeenCalled();
    expect(dailyReportService._updateStats).not.toHaveBeenCalled();
    await expect(dailyReportTransferService.importDbFromExcel(file)).resolves.toMatchObject({ created: 1 });
    expect(tx.set).toHaveBeenCalledWith({ name: 'daily_reports', id: existing.id }, expect.objectContaining({ createdAt: expect.any(Date) }));
    expect(dailyReportService._updateStats).toHaveBeenCalledTimes(1);
});
