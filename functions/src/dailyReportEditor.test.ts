import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as admin from 'firebase-admin';
import { dailyReportEditor, dailyReportWriterRoles } from './dailyReportEditor';
import { dailyRecipients } from './dailyReportMessages';
import { planReportChanges } from './dailyReportChanges';

const date = '2026-11-09';
const actor = (uid = 'office') => ({ auth: { uid, token: {} } } as any);
const call = (input: object, uid?: string) => dailyReportEditor.run({ date, ...input }, actor(uid)) as Promise<any>;
const report = (teamId = 'a') => ({
    date, teamId, siteId: 'site_a', writerId: 'untrusted',
    workers: [{ workerId: 'w', name: '가상 작업자', manDay: 1.5, unitPrice: 200000 }],
});
const code = (name: string) => (err: any) => err.code === name;

test('일보 편집 권한은 현행 운영 자료 작성 역할과 일치한다', () => {
    const rules = readFileSync(resolve(__dirname, '../../firestore.rules'), 'utf8');
    const roles = ['adminRoles', 'officeRoles', 'siteRoles'].flatMap(name => {
        const body = rules.split('function ' + name + '()')[1].split('];')[0];
        return Array.from(body.matchAll(/'([^']+)'/g), m => m[1]);
    });
    assert.deepEqual(new Set(dailyReportWriterRoles), new Set(roles));
});

test('인증되지 않은 요청, 읽기 전용 미리보기와 잘못된 날짜를 거절한다', async () => {
    await assert.rejects(dailyReportEditor.run({ action: 'open', date }, {} as any) as Promise<unknown>, code('unauthenticated'));
    await assert.rejects(call({ action: 'open' }, 'cy-preview-check'), code('permission-denied'));
    await assert.rejects(call({ action: 'open', date: '2026-02-30' }), code('invalid-argument'));
    await assert.rejects(call({ action: 'replace', version: '', reports: [], deleteIds: ['a'] }), code('invalid-argument'));
});

test('여러 원본의 순서가 달라도 내용이 같은 일보는 보존하고 달라진 한 쌍만 수정한다', () => {
    const before = [{ id: 'a', data: report() }, { id: 'b', data: { ...report(), weather: '구름' } }];
    const incoming = [{ id: 'c', data: { ...report(), weather: '맑음' } }, { id: 'd', data: report() }];
    const { next, changes } = planReportChanges(before, incoming);
    assert.deepEqual(next.map(row => row.id), ['b', 'a']);
    assert.equal(changes.length, 1);
    assert.equal(changes[0].before?.id, 'b');
    assert.equal(changes[0].after?.id, 'b');
});

test('일보 자동 쪽지는 설정 대상만 선택하며 동명 팀·동명이인과 끊어진 연결로 확대하지 않는다', () => {
    const users = [{ uid: 'leader', linkedWorkerIds: ['old'] }, { uid: 'other' }, { uid: 'member' }, { uid: 'off', status: 'suspended' }];
    const teams = [{ id: 'a', name: '동명', leaderId: 'w' }, { id: 'b', name: '동명', leaderId: 'o' }];
    const workers = [
        { id: 'w', legacyId: 'old', uid: 'leader', teamId: 'a', name: '테스트' },
        { id: 'o', uid: 'other', teamId: 'b', name: '테스트', role: '팀장' },
        { id: 'm', uid: 'member', teamId: 'a' }, { uid: 'off', teamId: 'a', role: '반장' },
    ];
    const recipients = (mode: string, fields = {}) => dailyRecipients({}, { mode, ...fields },
        { users, teams, workers }, { teamId: 'a', teamName: '동명' });
    assert.deepEqual(recipients('relatedTeamLeaders').recipientIds, ['leader']);
    assert.deepEqual(recipients('teamLeaders').recipientIds, ['leader', 'other']);
    assert.deepEqual(recipients('teamMembers', { teamIds: ['a'] }).recipientIds, ['leader', 'member']);
    assert.deepEqual(recipients('teamMembers', { teamNames: ['동명'] }).recipientIds, []);
    assert.deepEqual(recipients('users', { recipientIds: ['member', 'member'] }).recipientIds, ['member']);
    assert.deepEqual(recipients('allWorkers').recipientIds, ['leader', 'other', 'member']);
    assert.equal(recipients('allUsers').recipientScope, 'all');
    assert.deepEqual(recipients('noticeTargetPositions').recipientIds, []);
    assert.deepEqual(recipients('unsupported').recipientIds, []);
});

const local = /^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '');
test('가상 일보 교체는 변경된 원본을 보존하고 화면에서 선택한 문서만 원자적으로 교체한다', { skip: !local }, async t => {
    const app = admin.initializeApp({ projectId: 'demo-cy-daily-edit' });
    const db = app.firestore();
    const docs = db.collection('daily_reports');
    const open = () => call({ action: 'open' });
    const payload = (version: string) => ({ action: 'replace', version, reports: [report()], deleteIds: ['one'] });
    const user = db.doc('users/office');
    const reset = async () => {
        const rows = await docs.get();
        await Promise.all(rows.docs.map(d => d.ref.delete()));
        await user.set({ status: 'active', position: '사무', displayName: '시험 사용자' });
        await Promise.all(['teams/a', 'sites/site_a', 'workers/w'].map(path => db.doc(path).set({ totalManDay: 1.5 })));
        await db.doc('erp_message_settings/daily_report').delete();
        await docs.doc('one').set(report());
        await docs.doc('hidden').set(report('b'));
    };
    try {
        await reset();
        await t.test('교체 저장은 음수 단가를 거부하고 0원과 미지정을 구분한다', async () => {
            const base = payload((await open()).version);
            const worker = report().workers[0];
            const replacePrice = (unitPrice: number | null) => call({ ...base, reports: [
                { ...report(), workers: [{ ...worker, unitPrice }] },
            ] });
            await assert.rejects(replacePrice(-1000), code('invalid-argument'));
            assert.equal((await open()).version, base.version);
            const zero = await replacePrice(0);
            const zeroRow = zero.reports.find(row => row.id === 'one');
            assert.equal(zeroRow.totalAmount, 0);
            assert.equal(zeroRow.workers[0].unitPrice, 0);
            const empty = await call({ ...payload(zero.version), reports: [
                { ...report(), workers: [{ ...worker, unitPrice: null }] },
            ] });
            assert.equal(empty.reports.find(row => row.id === 'one').workers[0].unitPrice, undefined);
            await reset();
        });
        await t.test('다른 팀이 추가한 일보나 같은 ID의 원본 변경을 감지하면 아무것도 쓰지 않는다', async () => {
            const first = await open();
            await docs.doc('other').set(report('c'));
            await assert.rejects(call(payload(first.version)), code('aborted'));
            const second = await open();
            await docs.doc('one').update({ workContent: '다른 창의 수정' });
            await assert.rejects(call(payload(second.version)), code('aborted'));
            assert.equal((await docs.doc('one').get()).data()?.workContent, '다른 창의 수정');
            assert.equal((await docs.get()).size, 3);
        });
        await t.test('잘못된 대상, 혼합 날짜, 일부 잘못된 행과 초과 쓰기는 첫 삭제 전 거절한다', async () => {
            const base = payload((await open()).version);
            await assert.rejects(call({ ...base, deleteIds: ['one', 'not-found'] }), code('aborted'));
            await assert.rejects(call({ ...base, deleteIds: ['one', 'one'] }), code('invalid-argument'));
            await assert.rejects(call({ ...base, reports: [report(), { ...report(), date: '2026-11-10' }] }), code('invalid-argument'));
            await assert.rejects(call({ ...base, reports: [report(), { ...report(), workers: [] }] }), code('invalid-argument'));
            await assert.rejects(call({ ...base, reports: Array(450).fill(report()) }), code('invalid-argument'));
            assert.equal((await docs.get()).size, 3);
            assert.ok((await docs.doc('one').get()).exists);
        });
        await t.test('편집 도중 권한이 회수되면 저장과 전체 날짜 조회를 거절한다', async () => {
            const base = payload((await open()).version);
            for (const profile of [{ role: '팀장' }, { status: 'suspended', position: '사무' }, { role: 'PAYROLL_MANAGER' }]) {
                await user.set(profile);
                await assert.rejects(call(base), code('permission-denied'));
                await assert.rejects(open(), code('permission-denied'));
            }
            await user.set({ status: 'active', roles: ['SITE_MANAGER'] });
        });
        await t.test('연속 저장 및 삭제 전용 저장에서도 숨은 문서와 서버 계산값을 유지한다', async () => {
            const saved = await call(payload((await open()).version));
            assert.equal(saved.reports.length, 3);
            assert.ok((await docs.doc('hidden').get()).exists);
            assert.equal((await docs.doc('one').get()).exists, true);
            const created = saved.reports.find(row => row.teamId === 'a');
            assert.equal(created.writerId, 'office');
            assert.equal(created.totalManDay, 1.5);
            assert.equal(created.totalAmount, 300000);
            assert.equal((await open()).version, saved.version);
            const next = await call({ action: 'replace', version: saved.version, reports: [], deleteIds: [created.id] });
            assert.equal(next.reports.length, 2);
            assert.ok((await docs.doc('hidden').get()).exists);
        });
        await t.test('빈 날짜의 동시 최초 저장도 하나만 반영한다', async () => {
            const emptyDate = '2026-11-10';
            const empty = await call({ action: 'open', date: emptyDate });
            const base = { action: 'replace', date: emptyDate, version: empty.version,
                reports: [{ ...report(), date: emptyDate }], deleteIds: [] };
            const results = await Promise.allSettled([call(base), call(base)]);
            assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
            assert.equal((await docs.where('date', '==', emptyDate).get()).size, 1);
        });
        await t.test('기존 협력사 팀 단위 배정은 개인 ID 없이 연결된 팀만 허용한다', async () => {
            const teamDay = '2026-11-12';
            const row = { ...report('partner_team'), date: teamDay, workers: [
                { workerId: '', name: '시험 협력팀', role: '팀', teamId: 'partner_team', manDay: 2, unitPrice: 40000 },
            ] };
            const empty = await call({ action: 'open', date: teamDay });
            const create = { action: 'replace', date: teamDay, version: empty.version, reports: [row], deleteIds: [] };
            const team = db.doc('teams/partner_team');
            const company = db.doc('companies/partner');
            await team.set({ companyId: 'partner', name: '시험 협력팀' });
            await company.set({ type: '시공사' });
            await assert.rejects(call(create), code('invalid-argument'));
            await company.set({ type: '협력사' });
            await assert.rejects(call({ ...create, reports: [{ ...row, teamId: 'partner' }] }), code('invalid-argument'));
            await assert.rejects(call({ ...create, reports: [{ ...row, workers: [{ ...row.workers[0], role: '작업자' }] }] }), code('invalid-argument'));
            const saved = await call(create);
            assert.equal(saved.reports[0].workers[0].workerId, '');
            assert.equal(saved.reports[0].totalAmount, 80000);
            await team.delete();
            await assert.rejects(call({ ...create, version: saved.version, deleteIds: [saved.reports[0].id] }), code('invalid-argument'));
            assert.equal((await call({ action: 'open', date: teamDay })).version, saved.version);
        });
        await t.test('응답 유실·재저장·수정·삭제 시 누계, 이력, 알림, 감사가 정확히 한 번씩 반영된다', async () => {
            await reset();
            const settings = db.doc('erp_message_settings/daily_report');
            await settings.set({ enabled: true, recipientScope: 'users', recipientIds: ['recipient', 'recipient'] });
            const company = db.doc('companies/combo');
            await company.set({ totalManDay: 10, clientTotalManDay: 5, constructorTotalManDay: 4, partnerTotalManDay: 1 });
            const testDate = '2026-11-15';
            const row = { ...report(), date: testDate, companyId: 'combo', constructorCompanyId: 'combo', partnerId: 'combo' };
            const start = await call({ date: testDate, action: 'open' });
            const create = { date: testDate, version: start.version, action: 'replace', deleteIds: [], reports: [row] };
            const count = async (name: string) => (await db.collection(name).get()).size;
            const collections = ['daily_report_logs', 'erp_messages', 'audit_logs'];
            const base = await Promise.all(collections.map(count));
            async function verify(n: number, delta: number) {
                assert.deepEqual(await Promise.all(collections.map(count)), base.map(x => x + n));
                for (const path of ['workers/w', 'sites/site_a', 'teams/a']) {
                    assert.equal((await db.doc(path).get()).get('totalManDay'), 1.5 + delta);
                }
                const combo = await company.get();
                assert.deepEqual(['totalManDay', 'clientTotalManDay', 'constructorTotalManDay', 'partnerTotalManDay']
                    .map(k => combo.get(k)), [10, 5, 4, 1].map(x => x + delta));
            }
            await call(create); // Simulate a client which never received the response.
            await assert.rejects(call(create), code('aborted'));
            await verify(1, 1.5);
            const saved = await call({ date: testDate, action: 'open' });
            const id = saved.reports[0].id;
            const again = { ...create, deleteIds: [id], version: saved.version };
            const noop = await call(again);
            assert.equal(noop.version, saved.version);
            await verify(1, 1.5);
            const changed = { ...row, workers: [{ ...row.workers[0], manDay: 2.25 }] };
            const edit = { ...again, reports: [changed] };
            const results = await Promise.allSettled([call(edit), call(edit)]);
            assert.equal(results.filter(x => x.status === 'fulfilled').length, 1);
            await verify(2, 2.25);
            const edited = await call({ date: testDate, action: 'open' });
            assert.equal(edited.reports[0].id, id);
            const logs = (await db.collection('daily_report_logs').where('reportId', '==', id).get()).docs;
            const update = logs.find(doc => doc.get('action') === 'updated')!;
            assert.equal(update.get('before.totalAmount'), 300000);
            assert.equal(update.get('after.totalAmount'), 450000);
            assert.equal(update.get('actor.uid'), 'office');
            assert.equal(update.get('workerChanges.updated')[0].changes[0].field, 'manDay');
            const message = await db.doc('erp_messages/' + update.id).get();
            assert.deepEqual(message.get('recipientIds'), ['recipient']);
            assert.match(message.get('body'), /수정/);
            assert.match(message.get('body'), /2\.25/);
            await call({ ...again, reports: [], version: edited.version });
            await verify(3, 0);
            await assert.rejects(call(create), code('aborted')); // delayed first save cannot restore the deleted row
            await verify(3, 0);
            const fresh = await call({ date: testDate, action: 'open' });
            await call({ ...create, version: fresh.version });
            await verify(4, 1.5);
        });
        await t.test('배차판이 이전 ID를 현재 ID로 변환해도 동일 작업자·팀의 차이만 누계에 반영한다', async () => {
            await reset();
            await db.doc('workers/w').update({ legacyId: 'old-worker' });
            await db.doc('teams/a').update({ legacyId: 'old-team' });
            await db.doc('sites/site_a').update({ legacyId: 'old-site' });
            await docs.doc('one').set({ ...report('old-team'), siteId: 'old-site',
                workers: [{ ...report().workers[0], workerId: 'old-worker' }], totalManDay: 1.5 });
            const base = payload((await open()).version);
            const edit = { ...base, reports: [{ ...report(), workers: [{ ...report().workers[0], manDay: 2 }] }] };
            const duplicate = db.doc('workers/other');
            await duplicate.set({ legacyId: 'old-worker', totalManDay: 4 });
            await assert.rejects(call(edit), code('failed-precondition'));
            await duplicate.delete();
            const result = await call(edit);
            assert.equal(result.reports.find(row => row.teamId === 'a').id, 'one');
            const generation = (await db.doc('daily_reports/_editor/days/' + date).get()).get('generation');
            const log = await db.doc('daily_report_logs/' + generation).get();
            assert.equal(log.get('action'), 'updated');
            assert.equal(log.get('workerChanges.updated').length, 1);
            assert.equal(log.get('workerChanges.added').length, 0);
            assert.equal(log.get('workerChanges.removed').length, 0);
            for (const path of ['workers/w', 'teams/a', 'sites/site_a']) {
                assert.equal((await db.doc(path).get()).get('totalManDay'), 2);
            }
            assert.equal((await db.doc('workers/old-worker').get()).exists, false);
        });
        await t.test('누계 대상 누락·형식 오류·잘못된 ID는 본문과 후속 기록 전체를 취소한다', async () => {
            await reset();
            const base = payload((await open()).version);
            const prior = (await db.collection('daily_report_logs').get()).size;
            const change = { ...report(), workers: [{ ...report().workers[0], manDay: 2 }] };
            await db.doc('teams/a').update({ totalManDay: '잘못된 값' });
            await assert.rejects(call({ ...base, reports: [change] }), code('failed-precondition'));
            await db.doc('teams/a').update({ totalManDay: '1.5' });
            await assert.rejects(call({ ...base, reports: [change, report('missing')] }), code('failed-precondition'));
            await assert.rejects(call({ ...base, reports: [report('bad/id')] }), code('invalid-argument'));
            assert.equal((await db.doc('workers/w').get()).get('totalManDay'), 1.5);
            assert.equal((await db.collection('daily_report_logs').get()).size, prior);
            assert.equal((await open()).version, base.version);
            await call({ ...base, reports: [change] });
            assert.equal((await db.doc('teams/a').get()).get('totalManDay'), 2);
        });
        await t.test('활성 수신 규칙·빈 대상·비활성 설정에 따라 발송 또는 건너뜀을 기록한다', async () => {
            await reset();
            const settings = db.doc('erp_message_settings/daily_report');
            await db.doc('workers/w').update({ uid: 'office', teamId: 'a', role: '팀장' });
            await settings.set({ enabled: true, events: {
                'dailyReport.updated': { recipientRule: { mode: 'relatedTeamLeaders' } },
                'dailyReport.deleted': { recipientRule: { mode: 'users', recipientIds: [] } },
                'dailyReport.created': { enabled: false },
            } });
            const prior = (await db.collection('erp_messages').get()).size;
            const beforeAudit = (await db.collection('audit_logs').get()).size;
            const updated = await call({ ...payload((await open()).version), reports: [{ ...report(), workContent: '수정' }] });
            const generation = () => db.doc('daily_reports/_editor/days/' + date).get().then(doc => doc.get('generation'));
            const message = await db.doc('erp_messages/' + await generation()).get();
            assert.deepEqual(message.get('recipientIds'), ['office']);
            const empty = await call({ ...payload(updated.version), reports: [] });
            const audit = await db.doc('audit_logs/' + await generation()).get();
            assert.equal(audit.get('action'), 'MESSAGE_AUTOMATION_SKIPPED');
            assert.equal(JSON.parse(audit.get('details')).reason, 'recipient-empty');
            await call({ ...payload(empty.version), deleteIds: [] });
            assert.equal((await db.collection('erp_messages').get()).size, prior + 1);
            assert.equal((await db.collection('audit_logs').get()).size, beforeAudit + 2);
        });
        await t.test('두 창의 같은 원본 저장 중 하나만 성공한다', async () => {
            await reset();
            const base = payload((await open()).version);
            const results = await Promise.allSettled([call(base), call(base)]);
            assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
            assert.equal((await docs.get()).size, 2);
        });
    } finally {
        await app.delete();
    }
});
