import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import { buildSummaryBaseRowsForTransaction, buildSummaryExcelData, filterSummaryRows } from '../WorkbookLedgerModel';
import { buildSalesAdjustmentChoices, verifySalesAdjustment } from './workbookSalesAdjustments';

const today = '2026-12-18';
const invoice: WorkbookLedgerEntry = {
    id: 'sale', transactionType: '매출', partnerName: '가상건설', date: '2024-02-29',
    siteName: '공사 1', description: '기성', supplyAmount: 14875200, taxAmount: 1487520,
    totalAmount: 16362720, paymentAmount: 0,
};
const receipt: WorkbookLedgerEntry = {
    ...invoice, id: 'deposit', date: '2024-05-02', supplyAmount: 0, taxAmount: 0, totalAmount: 0,
    matchedEntryId: invoice.id, paymentAmount: 12181360,
};
const credit: WorkbookLedgerEntry = {
    ...invoice, id: 'credit', partnerName: '(주)가상건설', siteName: '공사 1 정정', date: '2026-12-17',
    supplyAmount: -3801237, taxAmount: -380123, totalAmount: -4181360,
};
const ledger = [invoice, receipt, credit];

describe('sales adjustment matching', () => {
    it('ranks the unpaid balance ahead of the larger original and retains actual cash after linking', () => {
        const other = { ...invoice, id: 'other', siteName: credit.siteName };
        const entries = [...ledger, other];
        const { matches } = buildSalesAdjustmentChoices(entries, credit, today);
        expect(matches.map((item) => item.invoice.id)).toEqual(['sale', 'other']);
        expect(matches[0]).toMatchObject({ outstanding: 4181360, remaining: 0, reasons: ['잔액 일치'], received: 12181360 });
        expect(verifySalesAdjustment(entries, matches[0], today)).toBe(true);
        expect(buildSalesAdjustmentChoices(entries, invoice, today).matches).toEqual([matches[0]]);
        const linked = entries.map((entry) => entry === credit ? { ...credit, matchedEntryId: invoice.id } : entry);
        const before = buildSummaryBaseRowsForTransaction(linked, '매출', '2026-12-16');
        expect(before.find((row) => row.id === invoice.id)?.outstandingAmount).toBe(4181360);
        const rows = buildSummaryBaseRowsForTransaction(linked, '매출', today);
        const sale = rows.find((row) => row.id === invoice.id)!;
        expect(sale).toMatchObject({
            paymentDates: [receipt.date], outstandingAmount: 0, advanceAmount: 0,
            salesAdjustments: [{ id: 'credit', amount: 4181360, date: credit.date, manual: true }],
        });
        expect(filterSummaryRows(rows, {
            startDate: '2024-01-01', endDate: '2024-12-31', mode: '미수금', partnerName: '', siteName: '', teamName: '',
        }).map((row) => row.id)).toEqual(['other']);
        const excel = buildSummaryExcelData(rows, '매출');
        expect(excel[excel.length - 1][excel[0].indexOf('수금금액')]).toBe(12181360);
        expect(buildSalesAdjustmentChoices(linked, other, today).matches).toHaveLength(0);
    });

    it('counts original cash, prior credits and advance usage without turning excess credit into an advance', () => {
        const origin = { ...invoice, paymentAmount: 12000000 };
        const advance = { ...invoice, id: 'prior', date: '2024-01-10', paymentAmount: invoice.totalAmount + 100000 };
        const usage = { ...receipt, sourceType: 'advanceUsage', sourceId: advance.id, paymentAmount: 100000 };
        const earlier = { ...credit, id: 'earlier', matchedEntryId: origin.id, totalAmount: -81360 };
        const partial = { ...credit, id: 'partial', totalAmount: -2000000 };
        const entries = [origin, advance, usage, earlier, partial, credit];
        const choices = buildSalesAdjustmentChoices(entries, origin, today);
        expect(choices.matches.map((m) => [m.adjustment.id, m.remaining])).toEqual([['credit', 0], ['partial', 2181360]]);
        expect(verifySalesAdjustment(entries, choices.matches[0], today)).toBe(true);
        expect(buildSalesAdjustmentChoices([...entries, { ...receipt, id: 'more', paymentAmount: 1 }], origin, today)
            .matches.map((m) => m.adjustment.id)).toEqual(['partial']);
    });

    it('excludes other partners, purchases, deleted, paid, later and mixed entries and detects a stale choice', () => {
        const entries = [
            ...ledger, { ...invoice, id: 'other', partnerName: '다른 건설' },
            { ...invoice, id: 'purchase', transactionType: '매입' as const }, { ...invoice, id: 'deleted', deletedAt: today },
            { ...invoice, id: 'later', date: today }, { ...invoice, id: 'closed', paymentAmount: invoice.totalAmount },
            { ...credit, id: 'mixed', paymentAmount: 1 }, { ...credit, id: 'future', date: '2026-12-19' },
        ];
        const { matches } = buildSalesAdjustmentChoices(entries, credit, today);
        expect(matches).toHaveLength(1);
        expect(buildSalesAdjustmentChoices(entries, invoice, today).matches).toHaveLength(1);
        expect(verifySalesAdjustment([invoice, { ...receipt, paymentAmount: receipt.paymentAmount + 1 }, credit], matches[0], today)).toBe(false);
        expect(verifySalesAdjustment([invoice, receipt, { ...credit, matchedEntryId: 'other' }], matches[0], today)).toBe(false);
    });

    it('does not reduce the balance a second time when confirming an implicit match', () => {
        const auto = { ...credit, siteName: invoice.siteName };
        const entries = [invoice, receipt, auto];
        const { matches, previous } = buildSalesAdjustmentChoices(entries, auto, today);
        expect(previous?.id).toEqual(invoice.id);
        expect(matches[0].outstanding).toEqual(4181360);
        expect(verifySalesAdjustment(entries, matches[0], today)).toBe(true);
    });

    it('leaves duplicate exact choices unselected and applies only the chosen credit to the requested sale', () => {
        const second = { ...invoice, id: 'second', paymentAmount: receipt.paymentAmount };
        const entries = [...ledger, second];
        const { matches } = buildSalesAdjustmentChoices(entries, credit, today);
        expect(matches).toHaveLength(2);
        expect(matches[1].score).toBe(matches[0].score);
        expect(verifySalesAdjustment(entries, matches[1], today)).toBe(true);
        const linked = [invoice, receipt, second, { ...credit, matchedEntryId: second.id }];
        const moved = buildSalesAdjustmentChoices(linked, linked[3], today);
        expect(moved.previous?.id).toBe(second.id);
        expect(moved.matches.map((m) => m.invoice.id)).toEqual([invoice.id]);
        expect(verifySalesAdjustment(linked, moved.matches[0], today)).toBe(true);
    });
});
