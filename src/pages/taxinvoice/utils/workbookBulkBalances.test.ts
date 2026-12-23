import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import { getBulkChanges, validateBulkPatch, WorkbookBulkPatch } from '../../../utils/workbookBulkEdit';
import { checkBulkBalances, getBulkBalanceDependencies } from './workbookBulkBalances';

const sale: WorkbookLedgerEntry = {
    id: 'sale', transactionType: '매출', partnerName: '가상 거래처', teamName: '검증팀',
    date: '2024-03-31', appliedYear: 2024, appliedMonth: 3,
    description: '공사', siteName: '시범 현장 공사명', note: '보존 메모',
    supplyAmount: 100000, taxAmount: 10000, totalAmount: 110000, paymentAmount: 0,
    createdAt: '2024-04-20T00:00:00.000Z',
};
const receipt = {
    ...sale, id: 'receipt', date: '2024-04-16', supplyAmount: 0, taxAmount: 0, totalAmount: 0, paymentAmount: 110000,
};
const check = (rows: WorkbookLedgerEntry[], selected: WorkbookLedgerEntry[], patch: WorkbookBulkPatch) =>
    checkBulkBalances(rows, selected, patch, '2026-12-23', async () => []);

it('includes hidden receipts for both partner groups and direct links, not unrelated sales or purchases', () => {
    const otherSite = { ...receipt, partnerName: '㈜가상거래처', siteName: '다른 현장' };
    const nextPartner = { ...receipt, id: 'new', partnerName: '주식회사 다른 업체' };
    const linked = { ...receipt, id: 'linked', partnerName: '제3자', matchedEntryId: sale.id };
    const rows = [sale, otherSite, nextPartner, linked, { ...sale, id: 'another', partnerName: '제3자' },
        { ...receipt, id: 'purchase', transactionType: '매입' as const }];
    expect(getBulkBalanceDependencies(rows, [sale], { partnerName: '다른 업체' })).toEqual([otherSite, nextPartner, linked]);
});

it('preserves unchecked values, allows explicit clearing and omits no-op updates', () => {
    const rows = [sale, { ...receipt, note: '' }];
    expect(getBulkChanges(rows, { note: '', appliedMonth: 3 })).toEqual([
        expect.objectContaining({ id: 'sale', changes: { note: '' } }),
    ]);
    expect(rows[0].note).toBe('보존 메모');
});

it.each([{}, { appliedMonth: 13 }, { appliedYear: 1999 }, { date: '2026-02-30' },
    { partnerName: '   ' }, { matchedEntryId: 'new' }, { paymentAmount: 0 }])('rejects unsafe patches %o', patch => {
    expect(() => validateBulkPatch(patch as WorkbookBulkPatch)).toThrow();
});

it('permits a verifiable shortened site or an aligned edit on both sides without losing a legacy receipt', async () => {
    const all = [sale, receipt];
    await expect(check(all, [sale], { siteName: '시범 현장' })).resolves.toBeUndefined();
    await expect(check(all, all, { siteName: '새 현장', teamName: '신규팀' })).resolves.toBeUndefined();
});

it('blocks a changed allocation to or from a hidden row, including an explicit counterparty mismatch', async () => {
    const all = [sale, receipt];
    await expect(check(all, [receipt], { teamName: '다른팀' })).rejects.toThrow('잔액');
    await expect(check(all, [sale], { siteName: '무관한 현장' })).rejects.toThrow('잔액');
    await expect(check([sale, { ...receipt, matchedEntryId: 'sale' }], [sale], { partnerName: '다른 업체' }))
        .rejects.toThrow('거래처');
    await expect(check([sale], [receipt], { note: '확인' })).rejects.toThrow('새로고침');
});
