import { isDeepStrictEqual } from 'node:util';
import type { Timestamp } from 'firebase-admin/firestore';
import { https } from 'firebase-functions/v1';
import { REPORT_FIELD_LABELS, WORKER_FIELD_LABELS, ReportEntry, ReportChange } from './dailyReportChanges';

type Row = FirebaseFirestore.DocumentData;
const validId = (id: unknown) => typeof id === 'string' && !!id.trim() && !id.includes('/') && id !== '.' && id !== '..';
export function validReportDate(date: unknown) {
    return typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date)
        && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}
function requireValid(condition: unknown): asserts condition {
    if (!condition) throw new https.HttpsError('invalid-argument', '수정할 일보와 작업자, 공수 및 단가를 확인해 주세요.');
}

export function validTargetIds(ids: unknown): asserts ids is string[] {
    requireValid(Array.isArray(ids) && ids.length && ids.every(validId) && new Set(ids).size === ids.length);
}

// Use the Firestore document revision, not a client timestamp. Even legacy
// reports without updatedAt reject delayed requests and delete/recreate races.
export function targetVersion(doc: FirebaseFirestore.DocumentSnapshot) {
    const t = doc.updateTime;
    return t ? t.seconds + ':' + t.nanoseconds : null;
}

function applyFields(before: Row, updates: Row, worker: boolean) {
    requireValid(updates && typeof updates === 'object' && !Array.isArray(updates));
    const next = { ...before };
    for (const [key, val] of Object.entries(updates)) {
        const labels = worker ? WORKER_FIELD_LABELS : REPORT_FIELD_LABELS;
        requireValid(Object.hasOwn(labels, key) && key !== 'totalAmount' && key !== 'totalManDay');
        if (key === 'unitPrice' || key === 'manDay') {
            requireValid((key === 'unitPrice' && val === null) || (Number.isFinite(val) && val >= 0));
        } else {
            requireValid(val === null || typeof val === 'string');
            if (key === 'date') requireValid(validReportDate(val));
            if (key === 'status') requireValid(['attendance', 'absent', 'half'].includes(val));
            if (key === 'name') requireValid(!!val?.trim());
            if (!worker && (key === 'teamId' || key === 'siteId')) requireValid(validId(val));
            if (key.endsWith('Id') && val) requireValid(validId(val));
        }
        // Normalized clients can represent a missing field as null or ''.
        if (before[key] == null && (val == null || val === '') && key !== 'workerId') continue;
        next[key] = val;
    }
    return next;
}

const amount = (value: unknown) => {
    const n = value == null || value === '' ? 0 : Number(value);
    requireValid(Number.isFinite(n));
    return n;
};

// An indexed item carries only the fields the caller changed. Start from the
// server row so hidden/legacy fields on the worker or report survive an edit.
export function targetedChange(doc: FirebaseFirestore.DocumentSnapshot, edit: Row, now: Timestamp): ReportChange | null {
    const before: ReportEntry = { id: doc.id, data: doc.data()! };
    if (!doc.exists || targetVersion(doc) !== edit.version) {
        throw new https.HttpsError('aborted', '다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.');
    }
    if (edit.delete === true) {
        requireValid(edit.rows === undefined && edit.updates === undefined);
        return { before };
    }
    requireValid(edit.delete === undefined && (edit.updates !== undefined || edit.rows !== undefined));
    const data = applyFields(before.data, edit.updates ?? {}, false);
    let origins: (number | null)[] | undefined;
    if (edit.rows !== undefined) {
        requireValid(Array.isArray(edit.rows));
        const workers = before.data.workers || [];
        requireValid(Array.isArray(workers));
        const taken = new Set<number>();
        origins = [];
        data.workers = edit.rows.map((row: Row) => {
            requireValid(row && typeof row === 'object' && !Array.isArray(row));
            const i = row.index;
            if (i != null) {
                requireValid(Number.isInteger(i) && workers[i] && !taken.has(i));
                taken.add(i);
            }
            origins.push(i ?? null);
            const prior = i == null ? {} : workers[i];
            const worker = applyFields(prior, row.values ?? {}, true);
            if (i == null || worker.workerId !== prior.workerId) {
                requireValid((validId(worker.workerId) || (worker.workerId === '' && worker.role === '팀'
                    && worker.teamId === data.teamId)) && typeof worker.name === 'string' && !!worker.name.trim());
            }
            if (i == null) requireValid(Number.isFinite(worker.manDay) && worker.manDay >= 0);
            if ('amount' in prior && (worker.manDay !== prior.manDay || worker.unitPrice !== prior.unitPrice)) {
                worker.amount = amount(worker.manDay) * amount(worker.unitPrice);
            }
            return worker;
        });
        data.totalManDay = data.workers.reduce((sum: number, w: Row) => sum + amount(w.manDay), 0);
        data.totalAmount = data.workers.reduce((sum: number, w: Row) => sum + amount(w.manDay) * amount(w.unitPrice), 0);
        requireValid(Number.isFinite(data.totalManDay) && Number.isFinite(data.totalAmount));
    }
    if (isDeepStrictEqual(before.data, data)) return null;
    if (data.teamId !== before.data.teamId || origins) {
        for (const w of data.workers || []) {
            if (w.workerId === '') requireValid(w.role === '팀' && w.teamId === data.teamId);
        }
    }
    return { before, after: { id: doc.id, data: { ...data, updatedAt: now } }, origins };
}
