import { activeNoticeUser, noticeLinkedWorkerIds } from './noticeAccess';
import type { ReportLog } from './dailyReportChanges';

type Row = FirebaseFirestore.DocumentData;
type Directory = { users: Row[]; workers: Row[]; teams: Row[] };
const text = (v: unknown) => String(v ?? '').trim();
const ids = (v: unknown) => Array.isArray(v) ? [...new Set(v.map(text).filter(Boolean))] : [];
const byUser = (users: Row[], description: string) => ({
    recipientScope: 'users', recipientIds: users.map(u => u.uid),
    recipientNames: users.map(u => u.displayName || u.email || u.uid), description,
});

// Use the same configured modes as messageRecipientResolver. Resolve links on the
// server. A duplicate team/leader name must never expand a targeted audience.
export function dailyRecipients(settings: Row, rule: Row, data: Directory, log: Row) {
    const mode = rule.mode || 'global';
    if (mode === 'allUsers' || (mode === 'global' && settings.recipientScope === 'all')) {
        return { recipientScope: 'all', recipientIds: [], recipientNames: ['전체 사용자'], description: '전체 사용자' };
    }
    if (mode === 'users' || mode === 'global') {
        const config = mode === 'global' ? settings : rule;
        const recipientIds = ids(config.recipientIds);
        return { recipientScope: 'users', recipientIds, recipientNames: ids(config.recipientNames),
            description: '지정 사용자 ' + recipientIds.length + '명' };
    }
    if (!['allWorkers', 'teamMembers', 'teamLeaders', 'relatedTeamLeaders'].includes(mode)) {
        return byUser([], '일보에 적용할 수 없는 수신 규칙');
    }
    const teamIds = new Set(ids(rule.teamIds));
    const teamNames = new Set(ids(rule.teamNames));
    const sameId = (r: Row, id: string) => !!id && [r.id, r.legacyId].includes(id);
    const teams = data.teams.filter(t => t.isActive !== false);
    const uniqueTeam = (name: string) => teams.filter(t => t.name === name).length === 1;
    if (mode === 'relatedTeamLeaders') {
        if (log.teamId) teamIds.add(log.teamId);
        else if (log.teamName) teamNames.add(log.teamName);
    }
    const allTeams = mode === 'teamLeaders' && !teamIds.size && !teamNames.size;
    const selected = teams.filter(t => allTeams || teamIds.has(t.id) || teamIds.has(t.legacyId)
        || (teamNames.has(t.name) && uniqueTeam(t.name)));
    const belongs = (w: Row, t: Row) => w.teamId ? sameId(t, w.teamId) : w.teamName === t.name && uniqueTeam(t.name);
    const workers = data.workers.filter(w => w.isActive !== false && !['퇴사', 'inactive', 'retired', 'archived', 'suspended'].includes(w.status));
    const workerIds = new Map<string, Row | null>();
    const workerUids = new Map<string, Row[]>();
    for (const w of workers) {
        for (const id of ids([w.id, w.legacyId])) workerIds.set(id, workerIds.has(id) ? null : w);
        if (w.uid) workerUids.set(w.uid, [...(workerUids.get(w.uid) || []), w]);
    }
    const eligible = (w: Row) => {
        if (mode === 'allWorkers') return true;
        const member = selected.some(t => belongs(w, t));
        if (mode === 'teamMembers') return member;
        return ((allTeams || member) && /팀장|반장|조장|leader|foreman/i.test(text(w.role).replace(/\s+/g, '')))
            || selected.some(t => t.leaderId ? workerIds.get(t.leaderId) === w
                : !!t.leaderName && t.leaderName === w.name && belongs(w, t)
                    && workers.filter(candidate => belongs(candidate, t) && candidate.name === t.leaderName).length === 1);
    };
    const recipients = data.users.filter(u => activeNoticeUser(u) && [
        ...(workerUids.get(u.uid) || []), ...noticeLinkedWorkerIds(u).map(id => workerIds.get(id)),
    ].some(w => w && eligible(w)));
    const labels = { allWorkers: '전체 작업자 계정', teamMembers: '선택 팀 소속', teamLeaders: '팀장', relatedTeamLeaders: '로그 해당 팀장' };
    return byUser(recipients, labels[mode] + ' ' + recipients.length + '명');
}

function messageBody(log: ReportLog) {
    const report = log.after || log.before!;
    const { added, removed, updated } = log.workerChanges;
    const detail = (c: Row) => c.label + ' ' + (c.before ?? '-') + ' → ' + (c.after ?? '-');
    return [
        '출력일보가 변동되었습니다.', '구분: 출력일보 ' + log.actionLabel,
        '변경일시: ' + log.createdAt.toDate().toLocaleString('ko-KR', { timeZone: 'Asia/Seoul' }),
        '처리자: ' + log.actor.name, '일보 ID: ' + log.reportId, '',
        '현장: ' + log.siteName, '팀: ' + log.teamName, '날짜: ' + log.reportDate,
        '총공수: ' + (report.totalManDay ?? 0) + '공수', '작업자: ' + (report.workers?.length || 0) + '명',
        '', '변동 요약', ...log.summaryLines, '', '상세 변동내용',
        ...log.fieldChanges.slice(0, 12).map(detail),
        ...added.slice(0, 8).map(w => '작업자 추가: ' + w.name + ' / ' + w.after.manDay + '공수 / ' + (w.after.workContent || '작업내용 없음')),
        ...removed.slice(0, 8).map(w => '작업자 삭제: ' + w.name + ' / ' + w.before.manDay + '공수 / ' + (w.before.workContent || '작업내용 없음')),
        ...updated.slice(0, 8).map(w => '작업자 수정: ' + w.name + ' / ' + w.changes.map(detail).join(', ')),
    ].join('\n');
}

export async function planDailyMessages(db: Pick<FirebaseFirestore.Firestore, 'doc' | 'collection'>, tx: FirebaseFirestore.Transaction, logs: ReportLog[]) {
    const settings = (await tx.get(db.doc('erp_message_settings/daily_report'))).data() || {};
    if (!settings.enabled) return [];
    const enabled = logs.map(log => {
        const event = 'dailyReport.' + log.action;
        const config = settings.events?.[event];
        return { event, log, enabled: config?.enabled ?? true, rule: config?.recipientRule || {} };
    }).filter(item => item.enabled);
    const data: Directory = { users: [], workers: [], teams: [] };
    if (enabled.some(({ rule }) => ['allWorkers', 'teamMembers', 'teamLeaders', 'relatedTeamLeaders'].includes(rule.mode))) {
        const [users, workers, teams] = await Promise.all([
            tx.get(db.collection('users').select('displayName', 'email', 'linkedWorkerIds', 'status', 'isActive')),
            tx.get(db.collection('workers').select('uid', 'legacyId', 'teamId', 'teamName', 'name', 'role', 'status', 'isActive')),
            tx.get(db.collection('teams').select('legacyId', 'name', 'leaderId', 'leaderName', 'isActive')),
        ]);
        data.users = users.docs.map(d => ({ ...d.data(), uid: d.id }));
        data.workers = workers.docs.map(d => ({ ...d.data(), id: d.id }));
        data.teams = teams.docs.map(d => ({ ...d.data(), id: d.id }));
    }
    const writes: { path: string; data: Row }[] = [];
    for (const { log, event, rule } of enabled) {
        const { recipientIds, recipientNames, recipientScope, description } = dailyRecipients(settings, rule, data, log);
        const sent = recipientScope === 'all' || recipientIds.length > 0;
        const title = '출력일보가 변동되었습니다';
        const priority = log.action === 'deleted' ? 'high' : 'normal';
        const now = log.createdAt;
        if (sent) writes.push({ path: 'erp_messages/' + log.id, data: {
            type: 'system', title, body: messageBody(log), category: '시스템', priority, status: 'active',
            senderId: 'system', senderName: 'ERP 시스템', senderEmail: null,
            recipientScope, recipientIds, recipientNames, readBy: ['system'], readAtBy: { system: now },
            pinned: false, actionLabel: null, actionUrl: null, createdAt: now, updatedAt: now, expiresAt: null,
        } });
        const eventLabel = '출력일보 ' + log.actionLabel;
        writes.push({ path: 'audit_logs/' + log.id, data: {
            action: sent ? 'MESSAGE_AUTOMATION_SENT' : 'MESSAGE_AUTOMATION_SKIPPED',
            category: 'MESSAGE_AUTOMATION', actorId: 'system', actorEmail: 'system', actorName: 'ERP 자동 메시지',
            targetId: sent ? log.id : event, targetName: eventLabel,
            details: JSON.stringify({ event, eventLabel, result: sent ? 'sent' : 'skipped', messageId: sent ? log.id : null,
                messageTitle: title, priority, actionUrl: null, recipientScope, recipientIds, recipientNames,
                recipientCount: recipientScope === 'all' ? null : recipientIds.length, recipientDescription: description,
                teamId: log.teamId, teamName: log.teamName, reason: sent ? null : 'recipient-empty', errorMessage: null }),
            timestamp: log.createdAtIso, createdAt: log.createdAtIso, updatedAt: log.createdAtIso,
        } });
    }
    return writes;
}
