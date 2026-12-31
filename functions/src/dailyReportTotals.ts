import { https } from 'firebase-functions/v1';
import type { ReportChange, ReportEntry } from './dailyReportChanges';

const number = (v: unknown) => {
    if (v == null || v === '') return 0;
    if ((typeof v === 'number' || typeof v === 'string') && Number.isFinite(Number(v))) return Number(v);
    throw new https.HttpsError('failed-precondition', '기존 누계 또는 일보의 공수 형식을 확인해 주세요. 저장하지 않았습니다.');
};

// The client previously incremented these counters after overwrite. Read the
// current values in the same transaction to avoid resetting legacy string totals
// or creating a partial master record for a deleted worker, team or company.
export async function planReportTotals(db: Pick<FirebaseFirestore.Firestore, 'doc'>, tx: FirebaseFirestore.Transaction, changes: ReportChange[]) {
    const deltas = new Map<string, Record<string, number>>();
    function add(collection: string, key: unknown, amount: number, field = 'totalManDay') {
        const id = String(key ?? '').trim();
        if (!id || !amount || (collection === 'workers' && id.startsWith('unknown'))) return;
        if (id.includes('/') || id === '.' || id === '..') {
            throw new https.HttpsError('invalid-argument', '누계 대상 ID를 확인해 주세요.');
        }
        const path = collection + '/' + id;
        const values = deltas.get(path) || {};
        values[field] = (values[field] || 0) + amount;
        deltas.set(path, values);
    }
    function apply(entry: ReportEntry, sign: number) {
        const row = entry.data;
        let sum = 0;
        for (const w of Array.isArray(row.workers) ? row.workers : []) {
            const manDay = Math.max(number(w?.manDay), 0);
            sum += manDay;
            add('workers', w?.workerId, sign * manDay);
        }
        const amount = sign * Math.max(number(row.totalManDay ?? sum), 0);
        add('teams', row.teamId, amount);
        add('sites', row.siteId, amount);
        add('companies', row.companyId, amount);
        add('companies', row.companyId, amount, 'clientTotalManDay');
        add('companies', row.constructorCompanyId, amount, 'constructorTotalManDay');
        add('companies', row.partnerId, amount, 'partnerTotalManDay');
    }
    for (const { before, after } of changes) {
        if (before) apply(before, -1);
        if (after) apply(after, 1);
    }
    // A scoped editor may live below a document. Resolve snapshot paths back to the
    // original relative keys so an alias or a nested collection cannot lose its delta.
    const relativeKey = (ref: FirebaseFirestore.DocumentReference) => ref.parent.id + '/' + ref.id;
    const refs = [...deltas].filter(([, fields]) => Object.values(fields).some(n => Math.abs(n) >= 0.000001))
        .map(([path]) => db.doc(path));
    const aliases = new Map<string, string>();
    const fields = ['totalManDay', 'clientTotalManDay', 'constructorTotalManDay', 'partnerTotalManDay'];
    const docs = refs.length ? await tx.getAll(...refs, { fieldMask: fields }) : [];
    const merged = new Map<string, { doc: FirebaseFirestore.DocumentSnapshot; delta: Record<string, number> }>();
    // The roster and site selectors map legacy IDs to current document IDs.
    // A unique explicit legacy link is required. Never link a counter by name.
    const resolved = await Promise.all(docs.map(async original => {
        if (original.exists) return original;
        const matches = await tx.get(original.ref.parent.where('legacyId', '==', original.id).limit(2).select(...fields));
        if (matches.size !== 1) {
            throw new https.HttpsError('failed-precondition', '공수 누계 대상이 없거나 이전 ID가 중복됩니다. 작업자·팀·현장·업체를 확인해 주세요. 저장하지 않았습니다.');
        }
        const target = matches.docs[0];
        aliases.set(relativeKey(original.ref), target.id);
        return target;
    }));
    resolved.forEach((doc, i) => {
        const row = merged.get(doc.ref.path) || { doc, delta: {} };
        for (const [key, amount] of Object.entries(deltas.get(relativeKey(docs[i].ref))!)) {
            row.delta[key] = (row.delta[key] || 0) + amount;
        }
        merged.set(doc.ref.path, row);
    });
    const updates = [...merged.values()].map(({ doc, delta }) => {
        const totals: Record<string, number> = {};
        for (const [key, amount] of Object.entries(delta)) {
            if (Math.abs(amount) >= 0.000001) totals[key] = number(number(doc.get(key)) + amount);
        }
        return { ref: doc.ref, totals };
    }).filter(row => Object.keys(row.totals).length);
    return { updates, aliases };
}
