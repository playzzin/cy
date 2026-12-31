import { createHash } from 'node:crypto';
import * as admin from 'firebase-admin';
import { Timestamp } from 'firebase-admin/firestore';
import { https } from 'firebase-functions/v1';
import { protectedRegion, requireCallableAuth } from './auth';
import { isPreviewIdentity } from './devPreviewPolicy';
import { planReportChanges, reportLog, ReportChange } from './dailyReportChanges';
import { targetedChange, targetVersion, validReportDate, validTargetIds } from './dailyReportMutations';
import { planDailyMessages } from './dailyReportMessages';
import { planReportTotals } from './dailyReportTotals';

// Match canWriteOperations exactly. The regression test compares this with firestore.rules.
export const dailyReportWriterRoles = new Set([
        'ADMIN', 'admin', 'administrator', 'super_admin', 'owner',
        'DEV', 'dev', 'Dev', 'DEVELOPER', 'developer', 'Developer',
        'SYSTEM_ADMIN', 'system_admin',
        'jhl2VTnk9V3C4EiZ4QQI', 'jhl2vtnk9v3c4eiz4qqi',
        'pos_jhl2VTnk9V3C4EiZ4QQI', 'pos_jhl2vtnk9v3c4eiz4qqi',
        '관리자', '사장', '실장', '개발', '개발자', '시스템관리자',
        '愿由ъ옄', '?ъ옣', '?ㅼ옣', '媛쒕컻', '媛쒕컻??', '?쒖뒪?쒓?由ъ옄',
        'OFFICE_STAFF', 'office_staff', 'office',
        '사무실직원', '사무직원', '사무',
        '?щТ?ㅼ쭅??', '?щТ吏곸썝',
        'SITE_MANAGER', 'site_manager', 'MANAGER', 'manager',
        'manager1', 'manager2', 'manager3',
        'pos_manager1', 'pos_manager2', 'pos_manager3',
        'MANAGER1', 'MANAGER2', 'MANAGER3',
        '매니저', '현장관리자', '현장소장',
        '매니저1', '매니저2', '매니저3',
        '메니저1', '메니저2', '메니저3',
        '留ㅻ땲?', '?꾩옣愿由ъ옄', '?꾩옣?뚯옣'
]);

type Row = Record<string, any>;
type Entry = { id: string; data: Row };

function assertWriter(profile?: Row) {
    const allowed = (value: unknown) => typeof value === 'string' && dailyReportWriterRoles.has(value);
    if (!profile || ('status' in profile && profile.status !== 'active')
        || !(['role', 'position', 'systemRole', 'accountType'].some(key => allowed(profile[key]))
            || ['roles', 'additionalPositions'].some(key => Array.isArray(profile[key]) && profile[key].some(allowed)))) {
        throw new https.HttpsError('permission-denied', '일보 편집 권한을 확인해 주세요.');
    }
}

function check(valid: unknown): asserts valid {
    if (!valid) throw new https.HttpsError('invalid-argument', '날짜, 대상 일보, 작업자 및 공수를 확인해 주세요.');
}

const isText = (v: unknown) => typeof v === 'string' && v.trim().length > 0;
const stringFields = (row: Row, fields: string[]) => Object.fromEntries(fields
    .filter(key => row[key] != null)
    .map(key => {
        check(typeof row[key] === 'string');
        return [key, row[key]];
    }));

function prepareReport(row: Row, date: string, uid: string, now: Timestamp): Row {
    check(row?.date === date && isText(row.siteId) && isText(row.teamId)
        && Array.isArray(row.workers) && row.workers.length > 0);
    const workers = row.workers.map((worker: Row) => {
        // The partner roster historically stores a team row without a personal ID.
        const teamOnly = worker?.role === '팀' && worker.workerId === '' && worker.teamId === row.teamId;
        check((teamOnly || isText(worker?.workerId)) && isText(worker.name)
            && Number.isFinite(worker.manDay) && worker.manDay >= 0
            && (worker.unitPrice == null || (Number.isFinite(worker.unitPrice) && worker.unitPrice >= 0))
            && (worker.status == null || ['attendance', 'absent', 'half'].includes(worker.status)));
        return {
            ...stringFields(worker, ['workerId', 'name', 'role', 'workContent', 'teamId', 'workerTeamId',
                'workerTeamName', 'salaryModel', 'payType', 'paymentType', 'siteType']),
            status: worker.status ?? 'attendance', manDay: worker.manDay,
            ...(worker.unitPrice != null && { unitPrice: worker.unitPrice }),
        };
    });
    const totalManDay = workers.reduce((sum, w) => sum + w.manDay, 0);
    const totalAmount = workers.reduce((sum, w) => sum + w.manDay * (w.unitPrice ?? 0), 0);
    check(Number.isFinite(totalManDay) && Number.isFinite(totalAmount));
    return {
        ...stringFields(row, ['siteId', 'siteName', 'siteAddress', 'teamId', 'teamName', 'responsibleTeamId',
            'responsibleTeamName', 'siteManagerId', 'siteManagerName', 'companyId', 'companyName',
            'constructorCompanyId', 'constructorCompanyName', 'partnerId', 'partnerName', 'weather',
            'workContent', 'siteType', 'paymentType']),
        date, workers, totalManDay, totalAmount, writerId: uid, createdAt: now, updatedAt: now,
    };
}

// The revision covers the complete source day, including legacy rows without updatedAt.
// A replacement returns its own committed baseline. A second read could include another editor's changes.
function ordered(value: any): any {
    if (value instanceof Timestamp) return [value.seconds, value.nanoseconds];
    if (Array.isArray(value)) return value.map(ordered);
    if (value && typeof value === 'object') return Object.fromEntries(
        Object.keys(value).sort().map(key => [key, ordered(value[key])]));
    return value;
}

function revision(date: string, entries: Entry[], generation: string) {
    const rows = entries.slice().sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    return createHash('sha256').update(JSON.stringify([date, generation, ordered(rows)])).digest('hex');
}

function serialize({ id, data }: Entry) {
    return { ...data, id,
        createdAt: data.createdAt instanceof Timestamp ? data.createdAt.toMillis() : data.createdAt ?? null,
        updatedAt: data.updatedAt instanceof Timestamp ? data.updatedAt.toMillis() : data.updatedAt ?? null,
    };
}

function session(date: string, entries: Entry[], generation: string) {
    return { date, version: revision(date, entries, generation), reports: entries.map(serialize) };
}

type Database = Pick<FirebaseFirestore.Firestore, 'doc' | 'collection'>;
type Transaction = FirebaseFirestore.Transaction;

async function checkPartners(db: Database, tx: Transaction, creates: Entry[]) {
    // Check the current team and company in this same transaction. Never infer a
    // team from a company name, or turn a team into an individual payroll worker.
    const teamIds = new Set<string>(creates.filter(entry =>
        entry.data.workers?.some((worker: Row) => worker.workerId === '')).map(entry => entry.data.teamId));
    if (teamIds.size) {
        const teams = await tx.getAll(...Array.from(teamIds, id => {
            check(!id.includes('/'));
            return db.collection('teams').doc(id);
        }));
        const companyIds = new Set<string>(teams.map(team => {
            const id = team.data()?.companyId;
            check(isText(id) && !id.includes('/'));
            return id;
        }));
        const companies = await tx.getAll(...Array.from(companyIds, id => db.collection('companies').doc(id)));
        check(companies.every(company => company.data()?.type === '협력사'));
    }
}

async function commitReports(db: Database, tx: Transaction, changes: ReportChange[],
    stats: Awaited<ReturnType<typeof planReportTotals>>, actor: Row, now: Timestamp, origin: string) {
    const { updates: totals, aliases } = stats;
    const source = db.collection('daily_reports');
    const logs = changes.map(change => reportLog(change, db.collection('daily_report_logs').doc().id, actor, now, aliases, origin));
    const messages = await planDailyMessages(db, tx, logs);

    // Firestore commits the report, counters, history, in-app message and
    // dispatch audit together. The browser never has to finish the write.
    for (const { before, after } of changes) {
        if (!after) tx.delete(source.doc(before.id));
        else if (!before) tx.create(source.doc(after.id), after.data);
        else tx.set(source.doc(after.id), after.data);
    }
    for (const { ref, totals: fields } of totals) tx.update(ref, { ...fields, updatedAt: now });
    for (const log of logs) tx.create(db.collection('daily_report_logs').doc(log.id), log);
    for (const message of messages) tx.create(db.doc(message.path), message.data);
    const generation = logs[0].id;
    const affectedDates = new Set(changes.flatMap(({ before, after }) =>
        [before?.data.date, after?.data.date].filter(validReportDate)));
    for (const date of affectedDates) tx.set(source.doc('_editor').collection('days').doc(date), { generation });
    return generation;
}

// Internal transaction entry point. The caller must authorize the actor and bind the database scope.
export async function editById(db: Database, tx: Transaction, input: Row, actor: Row, now: Timestamp,
    options: { units?: 'hundredths'; onCommittedLog?: (logId: string) => void } = {}) {
    const inspect = input.action === 'inspect';
    const ids = inspect ? input.ids : Array.isArray(input.edits) && input.edits.map((edit: Row) => edit?.id);
    validTargetIds(ids);
    const docs = await tx.getAll(...ids.map(id => db.collection('daily_reports').doc(id)));
    if (inspect) {
        return { records: docs.map(doc => ({
            id: doc.id, version: targetVersion(doc),
            report: doc.exists && !input.versionsOnly ? serialize({ id: doc.id, data: doc.data()! }) : null,
        })) };
    }

    const origin = input.source || 'dailyReportService';
    check(['dailyReportService', 'dailyReportBulkUpdate', 'dailyReportBulkDelete', 'salaryModelSync',
        'dailyReportWorkerMove'].includes(origin));
    const changes: ReportChange[] = [];
    const reports: ReturnType<typeof serialize>[] = [];
    const deletedIds: string[] = [];
    docs.forEach((doc, index) => {
        const edit = input.edits[index];
        check(doc.id === edit.id && isText(edit.version));
        const change = targetedChange(doc, edit, now, options.units);
        if (change) changes.push(change);
        if (change && !change.after) deletedIds.push(doc.id);
        else reports.push(serialize(change?.after ?? { id: doc.id, data: doc.data()! }));
    });
    if (changes.length) {
        await checkPartners(db, tx, changes.filter(c => c.after &&
            (c.origins || c.before.data.teamId !== c.after.data.teamId)).map(c => c.after));
        const stats = await planReportTotals(db, tx, changes);
        const logId = await commitReports(db, tx, changes, stats, actor, now, origin);
        options.onCommittedLog?.(logId);
    }
    return { reports, deletedIds, changedIds: changes.map(c => c.before.id) };
}

export const dailyReportEditor = protectedRegion.https.onCall(async (input, context) => {
    if (context.auth && isPreviewIdentity(context.auth.uid, context.auth.token)) {
        throw new https.HttpsError('permission-denied', '조회 미리보기에서는 일보를 편집할 수 없습니다.');
    }
    const { uid } = requireCallableAuth(context);
    const { action, date, version, reports, deleteIds } = input ?? {};
    const named = action === 'inspect' || action === 'mutate';
    check(named || (validReportDate(date) && (action === 'open' || action === 'replace')));
    if (action === 'replace') {
        check(typeof version === 'string' && /^[a-f0-9]{64}$/.test(version) && Array.isArray(reports) && Array.isArray(deleteIds)
            && deleteIds.every(isText) && new Set(deleteIds).size === deleteIds.length
            && reports.length + deleteIds.length > 0 && reports.length + deleteIds.length <= 450);
    }
    const db = admin.firestore();
    const source = db.collection('daily_reports');
    const now = Timestamp.now();
    const creates: Entry[] = action === 'replace' ? reports.map((row: Row, index: number) => ({
        // Two simultaneous first saves of an empty date also contend on the same document.
        id: 'day_' + version + '_' + index,
        data: prepareReport(row, date, uid, now),
    })) : [];
    const remove = new Set<string>(action === 'replace' ? deleteIds : []);
    return db.runTransaction(async tx => {
        const profile = (await tx.get(db.collection('users').doc(uid))).data();
        assertWriter(profile);
        const actor = { uid, name: profile.displayName || context.auth.token.name || '사용자', email: context.auth.token.email || null };
        if (named) return editById(db, tx, input, actor, now);
        const day = source.where('date', '==', date);
        // Even when a day becomes empty again, a delayed first save is stale.
        const state = source.doc('_editor').collection('days').doc(date);
        const generation = (await tx.get(state)).get('generation') || '';
        const snapshot = await tx.get(day);
        const entries = snapshot.docs.map(doc => ({ id: doc.id, data: doc.data() }));
        if (action === 'open') return session(date, entries, generation);
        const targets = entries.filter(entry => remove.has(entry.id));
        if (version !== revision(date, entries, generation) || targets.length !== remove.size) {
            throw new https.HttpsError('aborted', '다른 화면에서 일보가 변경됐습니다. 다시 조회해 주세요.');
        }
        await checkPartners(db, tx, creates);
        const plan = planReportChanges(targets, creates);
        if (!plan.changes.length) return session(date, entries, generation);
        const stats = await planReportTotals(db, tx, plan.changes);
        const { next, changes } = stats.aliases.size ? planReportChanges(targets, creates, stats.aliases) : plan;
        const nextGeneration = await commitReports(db, tx, changes, stats, actor, now, 'dailyReportOverwrite');
        return session(date, [...entries.filter(row => !remove.has(row.id)), ...next], nextGeneration);
    });
});
