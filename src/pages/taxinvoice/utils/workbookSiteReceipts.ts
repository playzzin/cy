import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import type { WorkbookLedgerLog } from '../../../types/workbookLedgerLog';
import {
    buildSummaryBaseRowsForTransaction, isAdvanceUsageEntry, normalizeDate,
    normalizePartnerMatchKey, normalizeText, SummaryEntry,
} from '../WorkbookLedgerModel';

type SiteChange = Pick<WorkbookLedgerLog, 'entryId' | 'before' | 'after' | 'createdAtIso'>;
type LoadChanges = (ids: string[]) => Promise<SiteChange[]>;
type RecordWithId = WorkbookLedgerEntry & { id: string };
type Pair = { invoice: RecordWithId; receipt: RecordWithId };

const site = (name?: string) => normalizeText(name).toLowerCase().replace(/\s+/g, ' ');
const key = (entry: WorkbookLedgerEntry, amount: number) => {
    const partner = normalizePartnerMatchKey(entry.partnerName);
    const team = normalizeText(entry.teamName).toLowerCase();
    if (!partner || !team || !entry.appliedYear || !entry.appliedMonth || !site(entry.siteName)) return '';
    return JSON.stringify([partner, team, entry.appliedYear, entry.appliedMonth, amount]);
};

const sameSettlement = (entry: RecordWithId, snap: Partial<WorkbookLedgerEntry>) =>
    snap.id === entry.id && snap.transactionType === '매출' && !snap.deletedAt
    && snap.date === entry.date && snap.totalAmount === entry.totalAmount
    && snap.paymentAmount === entry.paymentAmount && !snap.matchedEntryId
    && snap.appliedYear === entry.appliedYear && snap.appliedMonth === entry.appliedMonth
    && normalizeText(snap.partnerName) === entry.partnerName
    && normalizeText(snap.teamName) === entry.teamName;

// Only a recorded edit of the actual invoice or receipt can establish the
// previous site. Similar text or an equal amount alone is not evidence.
const wasRenamed = (entry: RecordWithId, other: RecordWithId, change?: SiteChange) => {
    if (!change?.before || !change.after || !change.createdAtIso) return false;
    if (!other.createdAt || other.createdAt > change.createdAtIso) return false;
    const previous = site(change.before.siteName);
    const current = site(entry.siteName);
    return previous === site(other.siteName) && site(change.after.siteName) === current
        && (previous.startsWith(current + ' ') || current.startsWith(previous + ' '))
        && sameSettlement(entry, change.before) && sameSettlement(entry, change.after);
};

export async function verifySiteRenameReceipts(
    entries: WorkbookLedgerEntry[], cutoff: string, loadChanges: LoadChanges,
): Promise<SummaryEntry[]> {
    const sales = entries.filter((e): e is RecordWithId =>
        Boolean(e.id) && !e.deletedAt && e.transactionType === '매출');
    const receipts = sales.filter(e => !e.matchedEntryId && e.totalAmount === 0 && e.paymentAmount > 0
        && !isAdvanceUsageEntry(e) && normalizeDate(e.date) && normalizeDate(e.date) <= cutoff);
    if (!receipts.length) return entries;

    const rows = buildSummaryBaseRowsForTransaction(sales, '매출', cutoff);
    const used = new Set(rows.flatMap(row => row.settlementEntryIds));
    const byId = new Map(sales.map(e => [e.id, e]));
    const open = new Map<string, RecordWithId[]>();
    for (const row of rows) {
        const invoice = byId.get(row.id);
        if (!invoice || invoice.matchedEntryId || row.outstandingAmount <= 0) continue;
        const k = key(invoice, row.outstandingAmount);
        if (k) open.set(k, [...(open.get(k) ?? []), invoice]);
    }

    const pairs = new Map<string, Pair | null>();
    for (const receipt of receipts) {
        if (used.has(receipt.id)) continue;
        const candidates = (open.get(key(receipt, receipt.paymentAmount)) ?? [])
            .filter(e => normalizeDate(e.date) && normalizeDate(e.date) <= normalizeDate(receipt.date));
        if (candidates.length !== 1) continue;
        const invoice = candidates[0];
        if (site(invoice.siteName) === site(receipt.siteName)) continue;
        // A second payment of the same amount is ambiguous too.
        pairs.set(invoice.id, pairs.has(invoice.id) ? null : { invoice, receipt });
    }

    const unique = Array.from(pairs.values()).filter((pair): pair is Pair => pair !== null);
    if (!unique.length) return entries;
    const changes = await loadChanges(unique.flatMap(({ invoice, receipt }) => [invoice.id, receipt.id]));
    const latest = new Map<string, SiteChange>();
    for (const change of changes) {
        if (change.createdAtIso > (latest.get(change.entryId)?.createdAtIso ?? '')) latest.set(change.entryId, change);
    }

    const confirmed = new Map<string, string>();
    for (const { invoice, receipt } of unique) {
        const saleChanged = wasRenamed(invoice, receipt, latest.get(invoice.id));
        const paymentChanged = wasRenamed(receipt, invoice, latest.get(receipt.id));
        if (saleChanged === paymentChanged) continue;

        // Replay the former site name within this partner's ledger. Require the
        // same receipt to close this invoice under the original matching rules.
        const edited = saleChanged ? invoice : receipt;
        const previousSite = saleChanged ? receipt.siteName : invoice.siteName;
        const partner = normalizePartnerMatchKey(invoice.partnerName);
        const before = sales.filter(e => normalizePartnerMatchKey(e.partnerName) === partner)
            .map(e => e.id === edited.id ? { ...e, siteName: previousSite } : e);
        const prior = buildSummaryBaseRowsForTransaction(before, '매출', cutoff).find(row => row.id === invoice.id);
        if (prior?.outstandingAmount === 0 && prior.advanceAmount === 0 && prior.settlementEntryIds.includes(receipt.id)) {
            confirmed.set(receipt.id, invoice.id);
        }
    }
    if (!confirmed.size) return entries;
    return entries.map(e => e.id && confirmed.has(e.id) ? { ...e, siteHistoryInvoiceId: confirmed.get(e.id) } : e);
}
