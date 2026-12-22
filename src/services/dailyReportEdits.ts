import { httpsCallable } from 'firebase/functions';
import { functions } from '../config/firebase';
import { syncPayTypeFields } from '../utils/payType';
import { normalizeLooseDateText } from '../utils/dateNormalization';
import type {
    DailyReport, DailyReportWorker, DailyReportWorkerRow,
    DailyReportWorkerBulkDeleteTarget, DailyReportWorkerBulkUpdateTarget,
} from './dailyReportService';

export interface DailyReportEdits {
    reportUpdates?: { reportId: string; updates: Partial<DailyReport> }[];
    workerUpdates?: DailyReportWorkerBulkUpdateTarget[];
    workerDeletes?: DailyReportWorkerBulkDeleteTarget[];
    emptyReportIds?: string[];
    originals?: DailyReportWorkerRow[];
    strictOriginalIds?: string[];
    originalReports?: DailyReport[];
    deleteIds?: string[];
    source?: 'dailyReportService' | 'dailyReportBulkUpdate' | 'dailyReportBulkDelete' | 'salaryModelSync' | 'dailyReportWorkerMove';
}

type Fields = Record<string, unknown>;
type Part = { index?: number; values?: Fields };
type Edit = { id: string; version: string; delete?: true; updates?: Fields; rows?: Part[] };
type RecordState = { id: string; version: string | null; report: DailyReport | null };
type MutationResult = { changedIds: string[]; reports: DailyReport[]; deletedIds: string[] };
type Request = { action: 'inspect'; ids: string[]; versionsOnly: boolean }
    | { action: 'mutate'; edits: Edit[]; source?: DailyReportEdits['source'] };
type Plan = {
    id: string; header: Partial<DailyReport>; update: DailyReportWorkerBulkUpdateTarget[];
    remove: DailyReportWorkerBulkDeleteTarget[]; deletion?: 'empty' | 'whole';
};

const headerKeys = ['date', 'siteId', 'siteName', 'siteAddress', 'teamId', 'teamName', 'responsibleTeamId',
    'responsibleTeamName', 'siteManagerId', 'siteManagerName', 'companyId', 'companyName', 'constructorCompanyId',
    'constructorCompanyName', 'partnerId', 'partnerName', 'weather', 'workContent', 'siteType', 'paymentType', 'writerId'];
const workerKeys = ['workerId', 'name', 'role', 'status', 'manDay', 'unitPrice', 'workContent', 'teamId',
    'workerTeamId', 'workerTeamName', 'payType', 'salaryModel', 'siteType', 'paymentType'];
const changed = () => new Error('다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.');
const unknown = () => new Error('일보 저장 결과를 확인할 수 없습니다. 다시 조회해 주세요.');
const equal = (a: unknown, b: unknown) => (a ?? null) === (b ?? null);
const matches = (a: Fields, b: Fields, keys: string[]) => keys.every(k => equal(a[k], b[k]));
const pick = (row: Fields, keys: string[]) => Object.fromEntries(
    keys.filter(k => row[k] !== undefined).map(k => [k, row[k]]),
);
const sync = (row: DailyReportWorker) => syncPayTypeFields(row, { returnUndefinedOnEmpty: true, priority: 'salaryModel' });
const comparable = (row: DailyReportWorker) => ({ ...sync(row), status: row.status ?? 'attendance', manDay: row.manDay ?? 0 });
const sameWorker = (a?: DailyReportWorker, b?: DailyReportWorker) =>
    !!a && !!b && matches(comparable(a), comparable(b), workerKeys);

function groupEdits(input: DailyReportEdits) {
    const groups = new Map<string, Plan>();
    const group = (id: string) => {
        if (!id || id.includes('/')) throw new Error('원본 일보 ID를 확인해 주세요.');
        const prior = groups.get(id);
        if (prior) return prior;
        const plan: Plan = { id, header: {}, update: [], remove: [] };
        groups.set(id, plan);
        return plan;
    };
    for (const request of input.reportUpdates || []) {
        const plan = group(request.reportId);
        for (const [field, value] of Object.entries(request.updates)) {
            if (value === undefined) continue;
            if (field in plan.header && (plan.header as Fields)[field] !== value) {
                throw new Error('같은 일보에 서로 다른 수정값이 있습니다. 내용을 확인해 주세요.');
            }
            (plan.header as Fields)[field] = value;
        }
    }
    for (const request of input.workerUpdates || []) group(request.reportId).update.push(request);
    for (const request of input.workerDeletes || []) group(request.reportId).remove.push(request);
    for (const id of input.emptyReportIds || []) group(id).deletion = 'empty';
    for (const id of input.deleteIds || []) group(id).deletion = 'whole';
    for (const plan of groups.values()) {
        const workerEdits = plan.update.length || plan.remove.length;
        if ((plan.deletion && (Object.keys(plan.header).length || workerEdits)) || (plan.header.workers && workerEdits)) {
            throw new Error('한 일보에 서로 다른 수정·삭제 방식이 지정되었습니다.');
        }
    }
    return groups;
}

function locate(report: DailyReport, target: DailyReportWorkerBulkDeleteTarget) {
    const index = target.workerIndex ?? report.workers.findIndex(w => w.workerId === target.workerId);
    if (!Number.isInteger(index) || index < 0) throw new Error('Worker not found in report. 작업자 행을 다시 조회해 주세요.');
    if (report.workers[index]?.workerId !== target.workerId) throw new Error('Worker row no longer matches report. 작업자 행을 다시 조회해 주세요.');
    return index;
}

// Callable responses serialize Firestore timestamps as integer milliseconds.
// Legacy text dates are kept literal. A missing timestamp is not a version.
function stamp(value: unknown) {
    if (value instanceof Date) return value.getTime();
    if (typeof value === 'object' && value && 'toMillis' in value && typeof value.toMillis === 'function') {
        return Math.floor(value.toMillis());
    }
    return typeof value === 'string' || typeof value === 'number' ? value : undefined;
}

// A concurrent edit of an unrelated row must survive the retry. A changed target,
// changed header being edited, or stale full-document replacement must not.
function verifyOriginal(plan: Plan, old: DailyReport, latest: DailyReport, strict: boolean, fromScreen: boolean) {
    const removingLast = plan.remove.length > 0 && plan.remove.length === latest.workers.length;
    const whole = strict || plan.deletion || removingLast || plan.header.workers
        || plan.header.siteId !== undefined || plan.header.siteName !== undefined;
    const keys = whole ? headerKeys : ['teamId', 'siteId', 'date', ...Object.keys(plan.header).filter(k => headerKeys.includes(k))];
    if (stamp(old.createdAt) !== undefined && stamp(old.createdAt) !== stamp(latest.createdAt)) throw changed();
    if (whole && stamp(old.updatedAt) !== undefined && stamp(old.updatedAt) !== stamp(latest.updatedAt)) throw changed();
    if (!matches({ ...old, date: normalizeLooseDateText(old.date) },
        { ...latest, date: normalizeLooseDateText(latest.date) }, keys)) throw changed();
    const before = old.workers || [];
    if (fromScreen && (before.length !== latest.workers.length || before.some((w, i) => w.workerId !== latest.workers[i].workerId))) {
        throw changed();
    }
    if (whole) {
        if (before.length !== latest.workers.length || before.some((w, i) => !sameWorker(w, latest.workers[i]))
            || !equal(old.totalManDay ?? 0, latest.totalManDay ?? 0)
            || !equal(old.totalAmount ?? 0, latest.totalAmount ?? 0)) throw changed();
    } else {
        for (const target of [...plan.update, ...plan.remove]) {
            const index = locate(old, target);
            if (!sameWorker(before[index], latest.workers[index])) throw changed();
            if (before.length !== latest.workers.length && before.filter(w => w.workerId === target.workerId).length !== 1) throw changed();
        }
    }
}

function prepareRows(plan: Plan, report: DailyReport) {
    const previous = report.workers;
    const used = new Set<number>();
    const removed = new Set<number>();
    const origins: (number | undefined)[] = [];
    let workers = [...previous];
    if (plan.header.workers) {
        workers = plan.header.workers.map(worker => {
            const index = previous.findIndex((w, i) => !used.has(i) && w.workerId === worker.workerId);
            if (index >= 0) used.add(index);
            origins.push(index >= 0 ? index : undefined);
            return sync(worker);
        });
    } else {
        for (const target of plan.update) {
            const index = locate(report, target);
            if (used.has(index)) throw new Error('Duplicate worker update target');
            used.add(index);
            const worker = { ...workers[index], ...target.updates };
            if (target.updates.salaryModel !== undefined || target.updates.payType !== undefined) {
                const normalized = sync(target.updates as DailyReportWorker);
                worker.salaryModel = normalized.salaryModel;
                worker.payType = normalized.payType;
            }
            if (target.updates.manDay !== undefined) {
                worker.manDay = Number(target.updates.manDay);
                if (!Number.isFinite(worker.manDay) || worker.manDay < 0) throw new Error('Invalid manDay');
            }
            if (target.updates.unitPrice != null) {
                worker.unitPrice = Number(target.updates.unitPrice);
                if (!Number.isFinite(worker.unitPrice) || worker.unitPrice < 0) throw new Error('Invalid unitPrice');
            }
            workers[index] = worker;
        }
        for (const target of plan.remove) {
            const index = locate(report, target);
            if (used.has(index)) throw new Error('Duplicate worker delete target');
            used.add(index);
            removed.add(index);
        }
        workers = workers.filter((_, i) => {
            if (removed.has(i)) return false;
            origins.push(i);
            return true;
        });
    }
    return { workers, origins };
}

type ResolveSite = (row: DailyReport) => Promise<DailyReport>;
async function prepareEdit(plan: Plan, current: RecordState, resolveSite: ResolveSite): Promise<Edit> {
    const { id, version, report } = current;
    if (!version) throw changed();
    if (plan.deletion === 'whole') return { id, version, delete: true };
    if (!report) throw unknown();
    if (plan.deletion === 'empty') {
        if (report.workers.length) throw changed();
        return { id, version, delete: true };
    }
    const { workers, origins } = prepareRows(plan, report);
    if (plan.remove.length && !workers.length) return { id, version, delete: true };
    const siteChanged = (['siteId', 'siteName'] as const).some(k =>
        plan.header[k] !== undefined && !equal(plan.header[k], report[k]));
    const next = { ...report, ...plan.header, workers };
    if (plan.header.date !== undefined) next.date = normalizeLooseDateText(plan.header.date);
    const merged = siteChanged ? await resolveSite(next) : next;
    const updates = pick(merged, headerKeys.filter(k => !equal((report as Fields)[k], (merged as Fields)[k])));
    const edit: Edit = { id, version, updates };
    if (siteChanged || plan.header.workers || plan.update.length || plan.remove.length) {
        edit.rows = merged.workers.map((w, i) => {
            const index = origins[i];
            const prior: Fields = index == null ? {} : report.workers[index];
            const values = pick(w, workerKeys.filter(k => !equal(prior[k], (w as Fields)[k])));
            return index == null ? { values } : { index, values };
        });
    }
    return edit;
}

export async function applyDailyReportEdits(input: DailyReportEdits, resolveSite: ResolveSite) {
    const groups = groupEdits(input);
    const ids = [...groups.keys()];
    const observed = new Map<string, DailyReport>();
    for (const row of input.originals || []) {
        if (!groups.has(row.reportId)) continue;
        if (row.originalReport?.id !== row.reportId) throw changed();
        observed.set(row.reportId, row.originalReport);
    }
    for (const report of input.originalReports || []) {
        if (report.id) observed.set(report.id, report);
    }
    if ((input.originals || input.originalReports?.length) && ids.some(id => !observed.has(id))) throw changed();
    const fromScreen = new Set(observed.keys());
    const source = input.source || (input.workerDeletes?.length || input.emptyReportIds?.length
        ? 'dailyReportBulkDelete' : ids.length > 1 || (input.workerUpdates?.length ?? 0) > 1
            ? 'dailyReportBulkUpdate' : 'dailyReportService');
    const strict = new Set(input.strictOriginalIds);
    const versionsOnly = !observed.size && [...groups.values()].every(plan => plan.deletion === 'whole');
    const summarize = (result: MutationResult) => ({
        updatedReportCount: result.reports.length,
        deletedReportCount: result.deletedIds.length,
        updatedWorkerCount: input.workerUpdates?.length || 0,
        deletedWorkerCount: input.workerDeletes?.length || 0,
        reports: result.reports,
    });
    const empty = { reports: [], deletedIds: [], changedIds: [] };
    if (!ids.length) return summarize(empty);
    const send = httpsCallable<Request, { records: RecordState[] } | MutationResult>(functions, 'dailyReportEditor');
    for (let attempt = 0; attempt < 3; attempt++) {
        const state = (await send({ action: 'inspect', ids, versionsOnly }).catch(error => {
            // Only a successfully inspected, absent document may trigger restore-as-new.
            if (error?.code === 'functions/not-found') throw unknown();
            throw error;
        })).data;
        if (!state || !('records' in state) || !Array.isArray(state.records)
            || state.records.length !== ids.length || state.records.some((r, i) => r?.id !== ids[i])) throw unknown();
        const pending: RecordState[] = [];
        for (const current of state.records) {
            const plan = groups.get(current.id)!;
            const original = observed.get(current.id);
            if (current.version === null) {
                if (original || attempt > 0) throw changed();
                if (plan.deletion === 'whole') continue;
                throw Object.assign(new Error('Report not found. 원본 일보가 없습니다.'), { code: 'functions/not-found' });
            }
            if (!versionsOnly) {
                const report = current.report;
                if (!report || report.id !== current.id) throw unknown();
                const latest = { ...report, workers: report.workers ?? [] };
                if (!Array.isArray(latest.workers)) throw new Error('기존 일보의 작업자 목록을 확인해 주세요.');
                if (original) verifyOriginal(plan, original, latest, strict.has(current.id), fromScreen.has(current.id));
                else observed.set(current.id, latest);
                current.report = latest;
            }
            pending.push(current);
        }
        const edits = await Promise.all(pending.map(current => prepareEdit(groups.get(current.id)!, current, resolveSite)));
        if (!edits.length) return summarize(empty);
        try {
            const result = (await send({ action: 'mutate', edits, source })).data;
            const expected = new Map(edits.map(edit => [edit.id, !!edit.delete]));
            if (!result || !('reports' in result) || !Array.isArray(result.reports) || !Array.isArray(result.deletedIds)
                || result.reports.some(row => !row?.id || expected.get(row.id) !== false || !expected.delete(row.id))
                || result.deletedIds.some(id => expected.get(id) !== true || !expected.delete(id)) || expected.size) throw unknown();
            return summarize(result);
        } catch (error) {
            const code = (error as { code?: string }).code;
            if (code === 'functions/aborted') {
                // Only a definite conflict can retry. Never resend a deletion or
                // a full replacement following a lost or ambiguous response.
                if (attempt < 2 && !versionsOnly && [...groups.values()].every(p => !p.deletion && !p.header.workers)) continue;
                throw changed();
            }
            if (code === 'functions/permission-denied' || code === 'functions/invalid-argument'
                || code === 'functions/failed-precondition' || code === 'functions/resource-exhausted') throw error;
            throw unknown();
        }
    }
    throw changed();
}
