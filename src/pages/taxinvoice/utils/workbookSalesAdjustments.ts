import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import {
    buildSummaryBaseRowsForTransaction, getSummaryDisplayedSettledAmount, isAdvanceUsageEntry,
    normalizeDate, normalizePartnerMatchKey, normalizeText, SummaryRow,
} from '../WorkbookLedgerModel';

export const isSalesAdjustment = (entry: WorkbookLedgerEntry) => (
    Boolean(entry.id) && !entry.deletedAt && entry.transactionType === '매출'
    && entry.totalAmount < 0 && !entry.paymentAmount && !isAdvanceUsageEntry(entry)
);

export interface SalesAdjustmentMatch {
    invoice: WorkbookLedgerEntry;
    adjustment: WorkbookLedgerEntry;
    previous?: SummaryRow;
    received: number;
    outstanding: number;
    remaining: number;
    reasons: string[];
    score: number;
}

const sameText = (left?: string, right?: string) =>
    Boolean(normalizeText(left)) && normalizeText(left).toLowerCase() === normalizeText(right).toLowerCase();

// Use the ledger's actual settlement calculation, including legacy receipts, advances and earlier credits.
export const buildSalesAdjustmentChoices = (
    entries: WorkbookLedgerEntry[], anchor: WorkbookLedgerEntry, today: string, verifiedRows?: SummaryRow[],
) => {
    const key = normalizePartnerMatchKey(anchor.partnerName);
    const sales = entries.filter((entry) => !entry.deletedAt && entry.transactionType === '매출');
    const rows = verifiedRows ?? buildSummaryBaseRowsForTransaction(sales, '매출', today);
    const byId = new Map(rows.map((row) => [row.id, row]));
    const applied = new Map<string, { row: SummaryRow; amount: number }>();
    rows.forEach((row) => row.salesAdjustments?.forEach(({ id, amount }) => applied.set(id, { row, amount })));
    const previousFor = (credit: WorkbookLedgerEntry) => credit.matchedEntryId
        ? byId.get(credit.matchedEntryId) : applied.get(credit.id ?? '')?.row;
    const fromCredit = isSalesAdjustment(anchor);
    const matches: SalesAdjustmentMatch[] = [];
    for (const other of sales) {
        if (!key || !other.id || other.id === anchor.id || normalizePartnerMatchKey(other.partnerName) !== key) continue;
        const invoice = fromCredit ? other : anchor;
        const adjustment = fromCredit ? anchor : other;
        if (!invoice.id || invoice.totalAmount <= 0 || !isSalesAdjustment(adjustment) || !adjustment.id) continue;
        if (adjustment.matchedEntryId && (!fromCredit || adjustment.matchedEntryId === invoice.id)) continue;
        const invoiceDate = normalizeDate(invoice.date);
        const adjustmentDate = normalizeDate(adjustment.date);
        if (!invoiceDate || !adjustmentDate || invoiceDate > adjustmentDate || adjustmentDate > today) continue;
        const row = byId.get(invoice.id);
        if (!row) continue;

        // An existing implicit match may already have reduced this row. Count that credit only once.
        const automatic = applied.get(adjustment.id);
        const outstanding = row.outstandingAmount + (automatic?.row.id === invoice.id ? automatic.amount : 0);
        const remaining = outstanding + adjustment.totalAmount;
        if (remaining < 0) continue;
        const reasons: string[] = [];
        let score = 0;
        if (remaining === 0) {
            reasons.push('잔액 일치');
            score += 100;
        }
        if (sameText(invoice.siteName, adjustment.siteName)) {
            reasons.push('현장 일치');
            score += 20;
        }
        if (sameText(invoice.teamName, adjustment.teamName)) {
            reasons.push('팀 일치');
            score += 5;
        }
        if (!reasons.length) reasons.push('거래처 일치');
        matches.push({
            invoice, adjustment, previous: previousFor(adjustment),
            received: getSummaryDisplayedSettledAmount(row), outstanding, remaining, reasons, score,
        });
    }
    const candidate = (match: SalesAdjustmentMatch) => fromCredit ? match.invoice : match.adjustment;
    matches.sort((a, b) => b.score - a.score || candidate(b).date.localeCompare(candidate(a).date)
        || (candidate(a).id ?? '').localeCompare(candidate(b).id ?? ''));
    return { anchor, fromCredit, previous: fromCredit ? previousFor(anchor) : undefined, matches };
};

export const verifySalesAdjustment = (
    entries: WorkbookLedgerEntry[], selected: SalesAdjustmentMatch, today: string,
) => {
    const adjustment = entries.find((entry) => entry.id === selected.adjustment.id);
    if (!adjustment || !isSalesAdjustment(adjustment) || adjustment.updatedAt !== selected.adjustment.updatedAt
        || adjustment.matchedEntryId !== selected.adjustment.matchedEntryId
        || adjustment.totalAmount !== selected.adjustment.totalAmount) return false;
    const before = buildSummaryBaseRowsForTransaction(entries, '매출', today);
    const current = buildSalesAdjustmentChoices(entries, adjustment, today, before).matches
        .find((match) => match.invoice.id === selected.invoice.id);
    if (!current?.invoice.id || current.invoice.updatedAt !== selected.invoice.updatedAt
        || current.invoice.settlementRevision !== selected.invoice.settlementRevision
        || current.previous?.id !== selected.previous?.id || current.outstanding !== selected.outstanding
        || current.received !== selected.received) return false;

    // A manual choice must not displace another automatic credit or consume an existing advance twice.
    const next = entries.map((entry) => entry.id === adjustment.id ? { ...entry, matchedEntryId: current.invoice.id } : entry);
    const after = new Map(buildSummaryBaseRowsForTransaction(next, '매출', today).map((row) => [row.id, row]));
    const target = after.get(current.invoice.id);
    if (!target || target.outstandingAmount !== current.remaining
        || !target.salesAdjustments?.some((credit) => credit.id === adjustment.id && credit.amount === -adjustment.totalAmount)) {
        return false;
    }
    return before.every((row) => {
        const saved = after.get(row.id);
        if (!saved || saved.advanceUsedAmount !== row.advanceUsedAmount) return false;
        return !row.salesAdjustments || row.salesAdjustments.every((credit) => credit.id === adjustment.id
            || saved.salesAdjustments?.some((other) => other.id === credit.id && other.amount === credit.amount));
    });
};
