import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import { buildSummaryBaseRowsForTransaction, buildSummaryExcelData, filterSummaryRows } from '../WorkbookLedgerModel';
import { verifySiteRenameReceipts } from './workbookSiteReceipts';

const sale: WorkbookLedgerEntry = {
    id: 'sale', transactionType: '매출', date: '2024-06-30', partnerName: '가상건설', teamName: '가상팀',
    appliedYear: 2024, appliedMonth: 6, siteName: '시험 현장 공사명', description: '노무',
    supplyAmount: 100000, taxAmount: 10000, totalAmount: 110000, paymentAmount: 0,
    createdAt: '2026-08-01T00:00:00.000Z',
};
const receipt: WorkbookLedgerEntry = {
    ...sale, id: 'receipt', date: '2025-01-24', supplyAmount: 0, taxAmount: 0, totalAmount: 0,
    paymentAmount: 110000, description: '입금',
};
const rename = (entry: WorkbookLedgerEntry) => ({
    entryId: entry.id!, createdAtIso: '2026-11-02T03:00:00.000Z', before: entry,
    after: { ...entry, siteName: '시험 현장', description: '명칭 정리' },
});
const day = '2026-11-11';
const filter = {
    mode: '미수금' as const, startDate: '2024-06-01', endDate: '2024-06-30',
    teamName: '', siteName: '', partnerName: '',
};
const summary = (entries: WorkbookLedgerEntry[]) => buildSummaryBaseRowsForTransaction(entries, '매출', day);

it('keeps a fully paid invoice closed across a documented site edit, without writing a link', async () => {
    const log = rename(sale);
    const input = [log.after, receipt];
    const load = jest.fn(async () => [log]);
    expect(filterSummaryRows(summary([sale, receipt]), filter)).toEqual([]);
    expect(filterSummaryRows(summary(input), filter)).toHaveLength(1);
    const verified = await verifySiteRenameReceipts(input, day, load);
    expect(load).toHaveBeenCalledWith(['sale', 'receipt']);
    expect(receipt).not.toHaveProperty('siteHistoryInvoiceId');
    expect(verified[1].matchedEntryId).toBeUndefined();
    const result = summary(verified);
    expect(filterSummaryRows(result, filter)).toEqual([]);
    expect(result[0]).toMatchObject({
        outstandingAmount: 0, advanceAmount: 0, settledAmount: 110000,
        settlementEntryIds: ['receipt'], paymentDates: ['2025-01-24'], siteHistoryReceiptId: 'receipt',
    });
    expect(buildSummaryExcelData(result, '매출')[1]).toContain('2025-01-24');
});

it('uses only the missing last installment when a receipt was renamed and avoids double counting a later manual link', async () => {
    const first = { ...receipt, id: 'first', paymentAmount: 30000, date: '2024-06-30' };
    const log = rename({ ...receipt, paymentAmount: 80000 });
    const load = jest.fn(async () => [log]);
    const result = summary(await verifySiteRenameReceipts([log.after, sale, first], day, load));
    expect(result[0]).toMatchObject({ settlementEntryIds: ['first', 'receipt'], outstandingAmount: 0, settledAmount: 110000 });
    const linked = { ...log.after, matchedEntryId: sale.id };
    const manual = summary(await verifySiteRenameReceipts([linked, sale, first], day, load));
    expect(manual[0].settledAmount).toBe(110000);
    expect(manual[0].siteHistoryReceiptId).toBeUndefined();
    expect(load).toHaveBeenCalledTimes(1);
});

it('does not infer a different project from a common prefix or use obsolete or contradictory changes', async () => {
    const log = rename(receipt);
    const input = [sale, log.after];
    const other = { ...log, before: { ...receipt, siteName: '별도 현장' } };
    for (const changes of [
        [], [other], [log, { ...other, createdAtIso: '2026-11-04T00:00:00.000Z' }],
        [{ ...log, before: { ...receipt, paymentAmount: 1 } }],
        [{ ...log, before: { ...receipt, matchedEntryId: 'other' } }],
        [{ ...log, createdAtIso: '2026-01-01T00:00:00.000Z' }],
    ]) {
        expect(await verifySiteRenameReceipts(input, day, async () => changes)).toBe(input);
    }
    await expect(verifySiteRenameReceipts(input, day, async () => { throw new Error('no history'); }))
        .rejects.toThrow('no history');
});

it('skips ambiguous pairs, different teams, months, amounts, explicit links, future and deleted receipts', async () => {
    const log = rename(receipt);
    const r = log.after;
    const load = jest.fn(async () => [log]);
    for (const input of [
        [sale, r, { ...sale, id: 'other' }], [sale, r, { ...r, id: 'other' }],
        [sale, { ...r, teamName: '다른팀' }], [sale, { ...r, appliedMonth: 7 }],
        [sale, { ...r, appliedYear: null }], [sale, { ...r, partnerName: '다른업체' }],
        [sale, { ...r, paymentAmount: 109999 }], [sale, { ...r, matchedEntryId: 'unknown' }],
        [sale, { ...r, date: '2026-11-12' }], [sale, { ...r, date: '2024-06-29' }],
        [sale, { ...r, deletedAt: '2026-09-30' }], [sale, { ...r, sourceType: 'advanceUsage' }],
        [sale, r, { ...sale, id: 'credit', matchedEntryId: 'sale', totalAmount: -10000 }],
    ]) {
        expect(await verifySiteRenameReceipts(input, day, load)).toBe(input);
    }
    expect(load).not.toHaveBeenCalled();
});
