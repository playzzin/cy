import type { WorkbookLedgerEntry } from '../../../services/workbookLedgerService';
import { getBulkChanges, WorkbookBulkPatch } from '../../../utils/workbookBulkEdit';
import { buildSummaryBaseRowsForTransaction, normalizePartnerMatchKey, SummaryRow } from '../WorkbookLedgerModel';
import { verifySiteRenameReceipts } from './workbookSiteReceipts';

type ReadSiteChanges = Parameters<typeof verifySiteRenameReceipts>[2];

// An unlinked receipt from another site can become a match while the preview
// is open. Keep both the old and new partner groups, across all dates.
export function getBulkBalanceDependencies(
    entries: WorkbookLedgerEntry[], selected: WorkbookLedgerEntry[], patch: WorkbookBulkPatch,
) {
    const changes = getBulkChanges(selected, patch);
    const edited = new Set(changes.map(row => row.id));
    const group = (row: WorkbookLedgerEntry) => row.transactionType + ':' + normalizePartnerMatchKey(row.partnerName);
    const partners = new Set(changes.flatMap(({ before, changes: fields }) => [group(before), group({ ...before, ...fields })]));
    const links = (row: WorkbookLedgerEntry) =>
        [row.matchedEntryId, row.sourceType === 'advanceUsage' ? row.sourceId : undefined].filter((id): id is string => !!id);
    const linked = new Set(changes.flatMap(row => links(row.before)));
    return entries.filter(row => row.id && !edited.has(row.id) &&
        (partners.has(group(row)) || linked.has(row.id) || links(row).some(id => edited.has(id))));
}

const balanceKey = (row: SummaryRow) => JSON.stringify([
    row.outstandingAmount, row.settledAmount, row.advanceUsedAmount, row.advanceAmount,
    [...row.settlementEntryIds].sort(),
    row.salesAdjustments?.map(c => [c.id, c.amount]).sort(),
]);

// Include hidden and older rows: a selected receipt can settle an invoice
// outside the current DB page. Never remap unrelated payments as a side effect.
export async function checkBulkBalances(
    entries: WorkbookLedgerEntry[], selected: WorkbookLedgerEntry[], patch: WorkbookBulkPatch,
    today: string, readHistory: ReadSiteChanges,
) {
    const changes = getBulkChanges(selected, patch);
    const edits = new Map(changes.map(item => [item.id, item.changes]));
    const current = new Map(entries.map(e => [e.id, e]));
    if (changes.some(({ id, before }) => !current.has(id) || current.get(id)?.updatedAt !== before.updatedAt)) {
        throw new Error('선택한 행이 변경되었거나 삭제됐습니다. 새로고침 후 다시 선택해 주세요.');
    }
    const proposed = entries.map(e => e.id && edits.has(e.id) ? { ...e, ...edits.get(e.id) } : e);
    const next = new Map(proposed.map(e => [e.id, e]));
    if (patch.partnerName !== undefined) {
        for (const row of entries) {
            const source = row.matchedEntryId && current.get(row.matchedEntryId);
            if (!source || !row.id || !source.id || (!edits.has(row.id) && !edits.has(source.id))) continue;
            if (normalizePartnerMatchKey(row.partnerName) === normalizePartnerMatchKey(source.partnerName)
                && normalizePartnerMatchKey(next.get(row.id)?.partnerName) !== normalizePartnerMatchKey(next.get(source.id)?.partnerName)) {
                throw new Error('연결된 거래의 거래처가 달라집니다. 원본과 연결 행을 함께 선택해 주세요.');
            }
        }
    }
    const createdAtIso = new Date().toISOString();
    const siteChanges = changes.filter(item => item.changes.siteName !== undefined).map(({ id }) => ({
        entryId: id, before: current.get(id), after: next.get(id), createdAtIso,
    }));
    const types = new Set(changes.map(item => item.before.transactionType));
    for (const type of Array.from(types)) {
        const [before, after] = type === '매출' ? await Promise.all([
            verifySiteRenameReceipts(entries, today, readHistory),
            verifySiteRenameReceipts(proposed, today, async ids => [...await readHistory(ids), ...siteChanges]),
        ]) : [entries, proposed];
        const previous = new Map(buildSummaryBaseRowsForTransaction(before, type, today).map(row => [row.id, balanceKey(row)]));
        const changed = buildSummaryBaseRowsForTransaction(after, type, today)
            .filter(row => previous.get(row.id) !== balanceKey(row));
        if (changed.length) {
            const first = changed[0];
            throw new Error(`${first.partnerName} ${first.issueDate} 등 ${changed.length}건의 입금·지급 연결 또는 잔액이 달라집니다. 원본과 관련 행을 함께 선택하거나 DB에서 먼저 매핑해 주세요.`);
        }
    }
}
