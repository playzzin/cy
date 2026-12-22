import type { Timestamp } from 'firebase-admin/firestore';

type Row = FirebaseFirestore.DocumentData;
export type ReportEntry = { id: string; data: Row };
export type ReportChange = { before?: ReportEntry; after?: ReportEntry; origins?: (number | null)[] };

// Keep the schema consumed by dailyReportLogService and the history screen.
export const REPORT_FIELD_LABELS: Record<string, string> = {
    date: '날짜',
    siteId: '현장 ID',
    siteAddress: '현장 주소',
    siteManagerId: '현장 관리자 ID',
    siteManagerName: '현장 관리자',
    siteName: '현장명',
    teamId: '팀 ID',
    teamName: '팀명',
    responsibleTeamId: '담당팀 ID',
    responsibleTeamName: '담당팀',
    companyId: '거래처 ID',
    companyName: '거래처',
    constructorCompanyId: '시공사 ID',
    constructorCompanyName: '시공사',
    partnerId: '협력사 ID',
    partnerName: '협력사',
    writerId: '작성자 ID',
    totalManDay: '총공수',
    totalAmount: '총금액',
    weather: '날씨',
    workContent: '작업내용',
    siteType: '현장 구분',
    paymentType: '정산 구분',
};

export const WORKER_FIELD_LABELS: Record<string, string> = {
    workerId: '작업자 ID',
    name: '작업자명',
    role: '직책',
    status: '출력 상태',
    manDay: '공수',
    workContent: '작업내용',
    teamId: '소속팀 ID',
    workerTeamId: '작업자 소속팀 ID',
    workerTeamName: '소속팀',
    unitPrice: '단가',
    payType: '급여 방식',
    salaryModel: '급여 모델',
    siteType: '현장 구분',
    paymentType: '정산 구분',
};

const actions = { created: '저장', updated: '수정', deleted: '삭제' };
const value = (v: unknown) => v == null || v === '' ? null : v;
const differences = (before: Row, after: Row, labels: Record<string, string>) =>
    Object.entries(labels).filter(([field]) => value(before[field]) !== value(after[field]))
        .map(([field, label]) => ({ field, label, before: value(before[field]), after: value(after[field]) }));

function contentKey({ data }: ReportEntry) {
    const fields = Object.keys(REPORT_FIELD_LABELS).filter(key => key !== 'writerId').map(key => value(data[key]));
    const workers = (Array.isArray(data.workers) ? data.workers : []).map((worker: Row) =>
        JSON.stringify(Object.keys(WORKER_FIELD_LABELS).map(key => value(worker?.[key])))).sort();
    return JSON.stringify([fields, workers]);
}

// A board may represent multiple legacy reports for the same site and team.
// Match identical rows first, then update only unambiguous one-to-one pairs.
export function planReportChanges(previous: ReportEntry[], incoming: ReportEntry[], aliases = new Map<string, string>()) {
    const groupKey = ({ data }: ReportEntry) => JSON.stringify([
        aliases.get('sites/' + data.siteId) || data.siteId, aliases.get('teams/' + data.teamId) || data.teamId,
    ]);
    const remaining = new Set(previous);
    const keys = new Map(previous.map(entry => [entry, contentKey(entry)]));
    const next = incoming.map(entry => {
        const key = contentKey(entry);
        const same = previous.find(old => remaining.has(old) && keys.get(old) === key);
        if (same) remaining.delete(same);
        return same || entry;
    });
    const changes: ReportChange[] = [];
    for (const [index, entry] of next.entries()) {
        if (keys.has(entry)) continue;
        const group = groupKey(entry);
        const candidates = [...remaining].filter(old => groupKey(old) === group);
        if (candidates.length !== 1 || incoming.filter((row, i) => !keys.has(next[i]) && groupKey(row) === group).length !== 1) {
            changes.push({ after: entry });
            continue;
        }
        const before = candidates[0];
        remaining.delete(before);
        const metadata = Object.fromEntries(Object.entries(before.data)
            .filter(([key]) => !(key in REPORT_FIELD_LABELS) && key !== 'workers'));
        const after = { id: before.id, data: { ...metadata, ...entry.data, createdAt: before.data.createdAt ?? entry.data.createdAt } };
        next[index] = after;
        changes.push({ before, after });
    }
    for (const before of remaining) changes.push({ before });
    return { next, changes };
}

function workerMap(rows: Row[], aliases: Map<string, string>) {
    const counts = new Map<string, number>();
    const map = new Map<string, Row>();
    for (const worker of Array.isArray(rows) ? rows : []) {
        if (!worker) continue;
        const id = String(aliases.get('workers/' + worker.workerId) || worker.workerId || worker.name || 'row').trim();
        const index = (counts.get(id) || 0) + 1;
        counts.set(id, index);
        map.set(id + '#' + index, worker);
    }
    return map;
}

function workerDiff(before: Row[], after: Row[], aliases: Map<string, string>, origins?: (number | null)[]) {
    // A worker can have two separate rows. Removing the first must not report
    // the second row as removed and the first as modified.
    const oldRows = origins ? new Map((before || []).map((worker, i) => ['row-' + i, worker] as const)) : workerMap(before, aliases);
    const newRows = origins ? new Map((after || []).map((worker, i) =>
        [origins[i] == null ? 'added-' + i : 'row-' + origins[i], worker] as const)) : workerMap(after, aliases);
    const additions: Row[] = [], removed: Row[] = [], updated: Row[] = [];
    const describe = (key: string, worker: Row) => ({
        key, name: worker.name || '작업자', workerId: worker.workerId || '', role: worker.role || null,
    });
    for (const [key, worker] of newRows) {
        const prior = oldRows.get(key);
        const item = { ...describe(key, worker), after: worker };
        if (!prior) additions.push(item);
        else {
            const changes = differences(prior, worker, WORKER_FIELD_LABELS);
            if (changes.length) updated.push({ ...item, before: prior, changes });
            oldRows.delete(key);
        }
    }
    for (const [key, worker] of oldRows) removed.push({ ...describe(key, worker), before: worker });
    return { added: additions, removed, updated };
}

function snapshot(entry?: ReportEntry): Row | null {
    if (!entry) return null;
    const keys = [...Object.keys(REPORT_FIELD_LABELS), 'legacyId', 'workers', 'createdAt', 'updatedAt'];
    return { id: entry.id, ...Object.fromEntries(keys.filter(k => k in entry.data).map(k => [k, entry.data[k]])) };
}

export function reportLog(change: ReportChange, id: string, actor: Row, now: Timestamp, aliases: Map<string, string>, source = 'dailyReportOverwrite') {
    const before = snapshot(change.before);
    const after = snapshot(change.after);
    const report = after || before!;
    const action = !before ? 'created' : !after ? 'deleted' : 'updated';
    const fieldChanges = before && after ? differences(before, after, REPORT_FIELD_LABELS) : [];
    const workerChanges = workerDiff(before?.workers, after?.workers, aliases, change.origins);
    const { added, removed, updated } = workerChanges;
    const summaryLines = ['출력일보 ' + actions[action]];
    if (fieldChanges.length) summaryLines.push('기본 정보 ' + fieldChanges.length + '개 항목 변경');
    if (added.length) summaryLines.push('작업자 추가 ' + added.length + '건');
    if (removed.length) summaryLines.push('작업자 삭제 ' + removed.length + '건');
    if (updated.length) summaryLines.push('작업자 수정 ' + updated.length + '건');
    return {
        id, action, actionLabel: actions[action], reportId: report.id, reportDate: report.date,
        siteId: report.siteId || null, siteName: report.siteName || report.siteId || '현장 미지정',
        teamId: report.teamId || null, teamName: report.teamName || report.responsibleTeamName || report.teamId || '팀 미지정',
        source, before, after, actor, fieldChanges, workerChanges, summaryLines,
        changeCount: fieldChanges.length + added.length + removed.length + updated.reduce((n, item) => n + item.changes.length, 0),
        summaryText: summaryLines.join('\n'), createdAt: now, createdAtIso: now.toDate().toISOString(),
    };
}

export type ReportLog = ReturnType<typeof reportLog>;
