import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';

export type FineExpense = Record<string, any> & { id: string };
const active = (row: FineExpense) => row.status !== 'CANCELLED' && !row.cancelledAt;
const safe = (value: string) => value.trim().replace(/[/#[\]?]/g, '_').replace(/\s+/g, '_').replace(/[^0-9A-Za-z가-힣_.:-]/g, '_') || 'blank';
const validDate = (value: unknown): value is string => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const hasExplicitLinks = (row: FineExpense) => Object.prototype.hasOwnProperty.call(row, 'fineSourceExpenseIds');
const monthlyOperation = (row: FineExpense) => 'vehicle-monthly-ledger:' + row.date.slice(0, 7);
const correctionOperation = (row: FineExpense) => 'vehicle-fine-target-correction:' + row.date.slice(0, 7) + ':' + row.vehicleId;
const correctedToDriver = (row: FineExpense) => row.fineChargeTarget === 'DRIVER' && row.lastOperationId === correctionOperation(row);
const hasMonthlyOrigin = (row: FineExpense) => row.lastOperationId === monthlyOperation(row)
    || (correctedToDriver(row) && row.operationId === monthlyOperation(row));
const ledgerPrefix = (row: FineExpense) => ['vehicle-ledger', row.date.slice(0, 7), safe(row.vehicleId), ''].join('__');

export function fineLedgerPeriod(row: FineExpense): { start: string; end: string } | null {
    if (row.type !== 'FINE' || typeof row.vehicleId !== 'string' || !row.vehicleId.trim() || !validDate(row.date)) return null;
    // Build the exact writer prefix. Sanitized vehicle IDs may themselves contain "__".
    const prefix = ledgerPrefix(row) + row.date + '__';
    if (!row.id.startsWith(prefix)) return null;
    const match = /^(\d{4}-\d{2}-\d{2})__FINE__(BILLING_TARGET|DRIVER)$/.exec(row.id.slice(prefix.length));
    if (!match || !validDate(match[1]) || match[1].slice(0, 7) !== row.date.slice(0, 7) || match[1] < row.date) return null;
    // The driver's correction updates the target in place without renaming the expense.
    if (match[2] !== (row.fineChargeTarget || 'BILLING_TARGET')
        && !(match[2] === 'BILLING_TARGET' && correctedToDriver(row))) return null;
    return { start: row.date, end: match[1] };
}

export function sourceBelongsToFine(anchor: FineExpense, source: FineExpense, explicit: boolean): boolean {
    if (source.type !== 'FINE' || !source.fineNotice || source.vehicleId !== anchor.vehicleId || !validDate(source.date)) return false;
    const period = fineLedgerPeriod(anchor);
    if (!period || source.date < period.start || source.date > period.end) return false;
    // Explicit links are persisted by the ledger writer. Legacy recovery requires
    // the exact monthly replacement operation, never an arbitrary cancelled row.
    if (explicit) return true;
    return !active(source) && source.lastOperationId === monthlyOperation(anchor) && hasMonthlyOrigin(anchor);
}

function uniqueLegacyAnchor(source: FineExpense, candidates: FineExpense[], intent: 'import' | Set<string>): FineExpense | undefined {
    const matches = candidates.filter(row => active(row) && sourceBelongsToFine(row, source, false));
    // A missing link hides the attachment. It must not authorize overwriting a
    // cancelled source if several live ledgers could already include its amount.
    if (matches.length > 1 && matches.some(row => !hasExplicitLinks(row))) {
        if (intent === 'import') {
            throw new functions.https.HttpsError('failed-precondition',
                source.date + ' 과태료에 해당하는 월대장이 여러 건입니다. 중복 청구를 막기 위해 등록을 보류했습니다. 차량과 배정 기간을 확인해 주세요.');
        }
        if (!matches.some(row => hasExplicitLinks(row) && Array.isArray(row.fineSourceExpenseIds) && row.fineSourceExpenseIds.includes(source.id))) {
            for (const row of matches) if (!hasExplicitLinks(row)) intent.add(row.id);
        }
    }
    return matches.length === 1 && !hasExplicitLinks(matches[0]) ? matches[0] : undefined;
}

function explicitSourceIds(anchor: FineExpense): string[] {
    const refs = anchor.fineSourceExpenseIds;
    if (!Array.isArray(refs) || refs.length > 200 || refs.some(id => typeof id !== 'string' || !id || id.includes('/') || id.length > 200)) {
        throw new functions.https.HttpsError('failed-precondition', '고지서 연결 정보를 확인해 주세요.');
    }
    return Array.from(new Set<string>(refs));
}

/** A manual cancellation releases the import. A replacement by a live ledger does not. */
export async function claimedFineExpenseIds(expenses: FineExpense[], readLedger: (prefix: string) => Promise<FineExpense[]>) {
    const claimed = new Set<string>();
    const archived = new Map<string, Map<string, FineExpense>>();
    for (const row of expenses) {
        if (active(row)) {
            claimed.add(row.id);
        } else if (row.type === 'FINE' && row.fineNotice && validDate(row.date)
            && typeof row.vehicleId === 'string' && row.vehicleId.trim()) {
            const prefix = ledgerPrefix(row) + row.date.slice(0, 8);
            if (!archived.has(prefix)) archived.set(prefix, new Map());
            archived.get(prefix)!.set(row.id, row);
        }
    }
    await Promise.all(Array.from(archived, async ([prefix, sources]) => {
        const anchors = (await readLedger(prefix)).filter(row => active(row) && !row.fineNotice && fineLedgerPeriod(row));
        for (const source of sources.values()) {
            const explicit = anchors.some(row => hasExplicitLinks(row) && sourceBelongsToFine(row, source, true)
                && explicitSourceIds(row).includes(source.id));
            if (explicit || uniqueLegacyAnchor(source, anchors, 'import')) claimed.add(source.id);
        }
    }));
    return claimed;
}

/** Read provenance only. Archived source rows never become payable expenses again. */
export async function loadFineNoticeLinks(ids: string[], transaction?: FirebaseFirestore.Transaction) {
    const db = admin.firestore();
    const getAll = (...refs: FirebaseFirestore.DocumentReference[]) =>
        transaction ? transaction.getAll(...refs) : db.getAll(...refs);
    const anchors = (await getAll(...ids.map(id => db.collection('vehicleExpenses').doc(id)))).map(snapshot => {
        const row: FineExpense = { ...snapshot.data(), id: snapshot.id };
        if (!snapshot.exists || row.type !== 'FINE' || !active(row)) {
            throw new functions.https.HttpsError('not-found', '과태료 내역이 변경되었습니다. 대장을 새로고침해 주세요.');
        }
        return row;
    });
    const legacyOperations = new Map<string, Set<string>>();
    for (const anchor of anchors) {
        if (anchor.fineNotice || hasExplicitLinks(anchor) || !fineLedgerPeriod(anchor)) continue;
        const op = monthlyOperation(anchor);
        if (!hasMonthlyOrigin(anchor)) continue;
        if (!legacyOperations.has(op)) legacyOperations.set(op, new Set([op]));
        legacyOperations.get(op)!.add(correctionOperation(anchor));
    }
    // Include corrected anchors in the uniqueness check even when the caller
    // requests only the uncorrected row. Group operations to avoid per-row reads.
    const legacyNotices = new Map<string, FineExpense[]>();
    const ambiguous = new Set<string>();
    for (const operations of legacyOperations.values()) {
        const values = Array.from(operations);
        const candidates: FineExpense[] = [];
        for (let i = 0; i < values.length; i += 30) {
            const query = db.collection('vehicleExpenses').where('lastOperationId', 'in', values.slice(i, i + 30)).limit(2000);
            const result = transaction ? await transaction.get(query) : await query.get();
            if (result.size === 2000) throw new functions.https.HttpsError('resource-exhausted', '연결할 고지서 내역을 확인해 주세요.');
            candidates.push(...result.docs.map(doc => ({ ...doc.data(), id: doc.id })));
        }
        const ledgers = candidates.filter(row => active(row) && !row.fineNotice && fineLedgerPeriod(row));
        for (const source of candidates) {
            if (active(source) || source.type !== 'FINE' || !source.fineNotice) continue;
            const match = uniqueLegacyAnchor(source, ledgers, ambiguous);
            if (!match) continue;
            if (!legacyNotices.has(match.id)) legacyNotices.set(match.id, []);
            legacyNotices.get(match.id)!.push(source);
        }
    }
    const items: Array<{ expenseId: string; anchor: FineExpense; notices: FineExpense[]; ambiguous: boolean }> = [];
    for (const anchor of anchors) {
        let notices: FineExpense[] = [];
        if (anchor.fineNotice) notices = [anchor];
        else if (fineLedgerPeriod(anchor)) {
            if (hasExplicitLinks(anchor)) {
                const unique = explicitSourceIds(anchor);
                if (unique.length) notices = (await getAll(...unique.map(id => db.collection('vehicleExpenses').doc(id))))
                    .filter(doc => doc.exists).map(doc => ({ ...doc.data(), id: doc.id }))
                    .filter(source => sourceBelongsToFine(anchor, source, true));
            } else notices = (legacyNotices.get(anchor.id) || []).filter(source => sourceBelongsToFine(anchor, source, false));
        }
        items.push({ expenseId: anchor.id, anchor, ambiguous: ambiguous.has(anchor.id),
            notices: notices.sort((a, b) => String(a.date).localeCompare(String(b.date)) || a.id.localeCompare(b.id)) });
    }
    return items;
}

const noticeKeys = ['attachmentRemoved', 'sourceFileName', 'sourceSha256', 'issuer', 'noticeType', 'extractedLicensePlate', 'violationDateTime',
    'violationLocation', 'violationDescription', 'dueDate', 'noticeNumber', 'electronicPaymentNumber', 'originalAmount', 'reductionAmount',
    'payableAmount', 'driverPenaltyAmount', 'ownerFineAmount', 'confidence', 'warnings', 'dedupeKey', 'manualMatch'];
export function publicFineNotice(source: FineExpense, anchorId: string) {
    return { id: source.id, vehicleId: source.vehicleId, vehiclePlate: source.vehiclePlate || '', date: source.date,
        type: 'FINE', amount: Number(source.amount) || 0, payer: source.payer || 'COMPANY',
        ...(anchorId !== source.id ? { attachmentExpenseId: anchorId } : {}),
        fineNotice: Object.fromEntries(noticeKeys.filter(key => source.fineNotice[key] !== undefined).map(key => [key, source.fineNotice[key]])) };
}
