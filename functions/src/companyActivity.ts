import * as admin from 'firebase-admin';
import * as functions from 'firebase-functions/v1';

type Row = FirebaseFirestore.DocumentData;
export type ActivityDay = {
    date: string; workers: number; sites: number; teams: number; reports: number; manDays: number;
};

const DAY = 86400000;
const validDay = (date: unknown): date is string => typeof date === 'string' && /^\d{4}-\d\d-\d\d$/.test(date)
    && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const koreaDate = (ms: number) => dayKey(ms + 9 * 3600000);
const fromDay = (through: string) => {
    const january = through.slice(0, 4) + '-01-01';
    const month = dayKey(Date.parse(through) - 29 * DAY);
    return month < january ? month : january;
};

export function isCompanySite(site?: Row) {
    return text(site?.companyName) === '㈜청연이엔지' && !text(site?.siteType).includes('외부팀')
        && !text(site?.partnerName).includes('외부');
}

// Keys exist only in memory. Never copy source documents, names or financial fields to the public collection.
export function aggregateActivity(reports: Row[], includedSites: Set<string>, from: string, through: string): ActivityDay[] {
    const days = new Map<string, {
        workers: Set<string>; sites: Set<string>; teams: Set<string>; manDays: number; reports: number;
    }>();
    for (const report of reports) {
        const { date, workers } = report;
        const siteId = text(report.siteId);
        if (!includedSites.has(siteId) || !validDay(date) || date < from || date > through
            || report.isDeleted || report.deletedAt || !Array.isArray(workers)) continue;
        const day = days.get(date) || {
            workers: new Set<string>(), teams: new Set<string>(), sites: new Set<string>(), manDays: 0, reports: 0,
        };
        let attendance = false;
        for (const worker of workers) {
            const key = text(worker?.workerId);
            const amount = Number(worker?.manDay);
            if (!key || worker.status === 'absent' || !Number.isFinite(amount) || amount <= 0) continue;
            attendance = true;
            day.workers.add(key);
            day.manDays += amount;
        }
        if (!attendance) continue;
        day.sites.add(siteId);
        if (text(report.teamId)) day.teams.add(text(report.teamId));
        day.reports++;
        days.set(date, day);
    }
    return Array.from(days, ([date, value]) => ({
        date, workers: value.workers.size, sites: value.sites.size, teams: value.teams.size,
        reports: value.reports, manDays: Math.round(value.manDays * 100) / 100,
    })).sort((a, b) => a.date.localeCompare(b.date));
}

function safeDay(row: ActivityDay): boolean {
    return !!row && validDay(row.date) && Object.keys(row).length === 6
        && [row.workers, row.sites, row.teams, row.reports].every(n => Number.isSafeInteger(n) && n >= 0)
        && Number.isFinite(row.manDays) && row.manDays > 0;
}

// Recalculate from current records, never add event deltas. A move recalculates both dates.
// A read-only snapshot keeps annual reconciliation from locking any operational documents.
export async function publishActivity(db: FirebaseFirestore.Firestore, changed?: unknown[], now = Date.now()) {
    const through = koreaDate(now);
    const from = fromDay(through);
    const dates = Array.from(new Set(changed?.filter(validDay).filter(date => date >= from && date <= through)));
    if (changed && !dates.length) return;
    const ref = db.doc('company_activity_public/summary');
    const reports = db.collection('daily_reports').select('date', 'teamId', 'siteId', 'workers', 'deletedAt', 'isDeleted');
    for (let attempt = 0; attempt < 5; attempt++) {
        const { previous, days } = await db.runTransaction(async tx => {
            const previous = await tx.get(ref);
            const old = previous.data();
            const incremental = changed && old?.version === 1 && old.through === through
                && Array.isArray(old.days) && old.days.every(safeDay);
            const query = incremental ? reports.where('date', 'in', dates)
                : reports.where('date', '>=', from).where('date', '<=', through);
            const rows = (await tx.get(query)).docs.map(doc => doc.data());
            const ids = Array.from(new Set(rows.map(row => text(row.siteId)).filter(id =>
                id && !id.includes('/') && Buffer.byteLength(id) <= 1500 && id !== '.' && id !== '..')));
            const sites = new Set<string>();
            for (let n = 0; n < ids.length; n += 150) {
                const refs = ids.slice(n, n + 150).map(id => db.collection('sites').doc(id));
                const records = await tx.getAll(...refs, { fieldMask: ['companyName', 'siteType', 'partnerName'] });
                for (const record of records) if (isCompanySite(record.data())) sites.add(record.id);
            }
            const keep: ActivityDay[] = incremental ? old.days.filter((d: ActivityDay) =>
                d.date >= from && d.date <= through && !dates.includes(d.date)) : [];
            const days = keep.concat(aggregateActivity(rows, sites, from, through)).sort((a, b) => a.date.localeCompare(b.date));
            return { previous, days };
        }, { readOnly: true });
        if (days.length > 366 || !days.every(safeDay)) throw new Error('Invalid daily totals');
        // Compare and swap to prevent late delivery or concurrent writes overwriting newer totals.
        const done = await db.runTransaction(async tx => {
            const latest = await tx.get(ref);
            if (latest.exists !== previous.exists || (latest.exists && !latest.updateTime!.isEqual(previous.updateTime!))) return false;
            if (latest.exists && latest.get('through') > through) return true;
            tx.set(ref, { version: 1, through, days, updatedAt: admin.firestore.FieldValue.serverTimestamp() });
            return true;
        });
        if (done) return;
    }
    throw new Error('Concurrent activity update');
}

const region = functions.runWith({ timeoutSeconds: 180, memory: '1GB', maxInstances: 1 }).region('asia-northeast3');
export const syncCompanyActivity = region.firestore.document('daily_reports/{reportId}')
    .onWrite(change => publishActivity(admin.firestore(), [change.before.get('date'), change.after.get('date')]));

// Restore the full snapshot after midnight, including changes to site membership and year boundaries.
export const rebuildCompanyActivity = region.pubsub.schedule('5 0 * * *').timeZone('Asia/Seoul')
    .onRun(() => publishActivity(admin.firestore()));
