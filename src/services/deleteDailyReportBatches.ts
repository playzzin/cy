import { dailyReportService, type DailyReport } from './dailyReportService';

// Administrative resets may span many transactions. Validate the entire list
// first. Never continue to another batch or to master data after a failed write.
export async function deleteDailyReportBatches(
    reports: DailyReport[],
    onProgress?: (done: number, total: number) => void,
): Promise<number> {
    const ids = reports.map(report => report.id);
    if (new Set(ids).size !== reports.length || ids.some(id =>
        !id?.trim() || id.includes('/') || id === '.' || id === '..')) {
        throw new Error('일보 원본의 ID가 없거나 잘못되었거나 중복되어 초기화를 중단했습니다.');
    }
    const batchSize = 100;
    for (let i = 0; i < reports.length; i += batchSize) {
        const originals = reports.slice(i, i + batchSize);
        await dailyReportService.deleteReports(originals.map(report => report.id!), originals);
        onProgress?.(i + originals.length, reports.length);
    }
    return reports.length;
}
