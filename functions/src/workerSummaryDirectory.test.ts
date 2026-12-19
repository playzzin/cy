import { strict as assert } from 'assert';
import { test } from 'node:test';
import * as admin from 'firebase-admin';
import { summaryDirectoryTeams } from './workerSummaryDirectory';
import { getTeamScopedData } from './teamScopedRead';

test('명단 팀 범위는 서버의 회사 연결로 결정하고 회사 미지정·외부회사·비활성 팀은 넓히지 않는다', () => {
    const teams = [
        { id: 'a', companyId: 'cy' }, { id: 'b', companyId: 'legacy-cy' },
        { id: 'c', companyName: '(주)청연이엔지' }, { id: 'none' },
        { id: 'external', companyId: 'outside', companyName: '청연' },
        { id: 'inactive', companyId: 'cy', isActive: false },
    ];
    const companies = [{ id: 'cy', legacyId: 'legacy-cy', name: '청연이엔지' }, { id: 'outside', name: '외부회사' }];
    assert.deepEqual(summaryDirectoryTeams(teams, companies, [teams[0]]).map(team => team.id), ['a', 'b', 'c']);
    assert.deepEqual(summaryDirectoryTeams(teams, companies, [teams[3]]).map(team => team.id), ['none']);
    assert.deepEqual(summaryDirectoryTeams(teams, companies, [teams[4]]).map(team => team.id), ['external']);
});

test('팀장 명단은 같은 회사 여러 팀을 포함하지만 급여·타팀 사진·외부회사와 일반 작업자 접근은 제외한다', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
    const app = admin.initializeApp({ projectId: 'demo-worker-summary-directory' });
    const db = app.firestore();
    const fixtures: Record<string, unknown> = {
        'users/leader': { status: 'active', position: '팀장', linkedWorkerIds: ['leader'] },
        'users/pending': { status: 'pending', position: '팀장', linkedWorkerIds: ['leader'] },
        'users/unlinked': { status: 'active', position: '팀장' },
        'users/worker': { status: 'active', accountType: 'worker', linkedWorkerIds: ['leader'] },
        'companies/cy': { name: '청연이엔지', legacyId: 'legacy-cy' },
        'companies/external': { name: '외부회사' },
        'teams/a': { name: '내팀', legacyId: 'legacy-a', companyId: 'cy', privateNote: 'secret' },
        'teams/b': { name: '다른내부팀', companyId: 'legacy-cy' },
        'teams/c': { name: '외부팀', companyId: 'external' },
        'workers/leader': { name: '가상팀장', teamId: 'a', role: '팀장', idNumber: '000000-0000000' },
        'workers/own': { name: '가상작업자', teamId: 'legacy-a', idNumber: '9913321234567', contact: '010-0000-4321', fileNameSaved: 'own-id', bankPhotoId: 'own-bank', directPayBankPhotoId: 'own-direct-bank', salary: 111 },
        'workers/other': { name: '가상다른팀', teamId: 'b', idNumber: 'synthetic-id', contact: 'synthetic-phone', address: '가상주소', bloodType: 'A', fileNameSaved: 'private-id', bankPhotoId: 'private-bank', directPayBankPhotoId: 'private-direct-bank', salary: 999, bankAccount: 'private-account', notes: 'secret' },
        'workers/retired': { name: '가상퇴사', teamId: 'b', status: '퇴사', idNumber: '990000-7654321', contact: '0200001111' },
        'workers/own-retired': { name: '가상내팀퇴사', teamId: 'a', status: '퇴사', fileNameSaved: 'retired-id' },
        'workers/blocked': { name: '가상출입금지', teamId: 'a', status: '출입금지', isActive: false },
        'workers/inactive': { name: '가상비활성', teamId: 'b', isActive: false },
        'workers/external': { name: '가상외부', teamId: 'c' },
        'workers/unassigned': { name: '가상미배정' },
    };
    try {
        const batch = db.batch();
        Object.entries(fixtures).forEach(([path, value]) => batch.set(db.doc(path), value as any));
        await batch.commit();
        const call = (collection: string, uid = 'leader') => getTeamScopedData.run({ collection, filters: { companyId: 'external', teamId: 'c' } }, { auth: { uid, token: {} } } as any);
        const directory = (await call('worker_summary_directory')).rows[0];
        assert.deepEqual(directory.teams.map((team: any) => team.id), ['a', 'b']);
        assert.deepEqual(directory.workers.map((worker: any) => worker.id), ['leader', 'other', 'own']);
        assert.deepEqual(directory.documentWorkerIds, ['leader', 'own']);
        const withRetired = (await getTeamScopedData.run({ collection: 'worker_summary_directory', filters: { includeRetired: true, companyId: 'external', teamId: 'c' } }, { auth: { uid: 'leader', token: {} } } as any)).rows[0];
        assert.deepEqual(withRetired.workers.map((worker: any) => worker.id), ['inactive', 'leader', 'other', 'own', 'own-retired', 'retired']);
        assert.deepEqual(withRetired.documentWorkerIds, ['leader', 'own', 'own-retired']);
        assert.equal(withRetired.workers.find((worker: any) => worker.id === 'own-retired').fileNameSaved, 'retired-id');
        const other = directory.workers.find((worker: any) => worker.id === 'other');
        assert.deepEqual(other, { id: 'other', name: '가상다른팀', teamId: 'b', idNumber: '******-*******', contact: '***-****-****', address: '가상주소', bloodType: 'A' });
        const own = directory.workers.find((worker: any) => worker.id === 'own');
        assert.equal(own.idNumber, '991332-*******');
        assert.equal(own.contact, '***-****-4321');
        const retired = withRetired.workers.find((worker: any) => worker.id === 'retired');
        assert.equal(retired.idNumber, '990000-*******');
        assert.equal(retired.contact, '***-****-1111');
        assert.doesNotMatch(JSON.stringify(withRetired), /000000-0000000|9913321234567|010-0000-4321|7654321|0200001111|synthetic-id|synthetic-phone/);
        assert.equal(directory.workers.find((worker: any) => worker.id === 'own').fileNameSaved, 'own-id');
        assert.equal(directory.workers.find((worker: any) => worker.id === 'own').directPayBankPhotoId, 'own-direct-bank');
        assert.equal(JSON.stringify(directory).includes('private-direct-bank'), false);
        assert.equal(JSON.stringify(directory).includes('secret'), false);
        assert.equal(JSON.stringify(directory).includes('salary'), false);
        const roster = (await call('workers')).rows;
        assert.deepEqual(roster.map((worker: any) => worker.id), ['blocked', 'leader', 'own', 'own-retired']);
        assert.equal(roster.find((worker: any) => worker.id === 'leader').idNumber, '000000-0000000');
        assert.equal(roster.find((worker: any) => worker.id === 'own').idNumber, '991332-*******');
        assert.equal(roster.find((worker: any) => worker.id === 'own').contact, '010-0000-4321');
        assert.equal((await db.doc('workers/own').get()).data()?.idNumber, '9913321234567');
        const reveal = (workerIds: string[], view = 'summary', includeRetired = false, uid = 'leader', token = {}) =>
            getTeamScopedData.run({ collection: 'worker_report_identifiers', filters: {
                workerIds, view, includeRetired, teamId: 'c', companyId: 'external',
            } }, { auth: { uid, token } } as any);
        const denied = (error: any) => error.code === 'permission-denied';
        assert.deepEqual((await reveal(['own'], 'detail')).rows, [
            { id: 'own', idNumber: '9913321234567', contact: '010-0000-4321' },
        ]);
        assert.deepEqual((await reveal(['other'])).rows, [
            { id: 'other', idNumber: 'synthetic-id', contact: 'synthetic-phone' },
        ]);
        await assert.rejects(reveal(['other'], 'detail'), denied);
        await assert.rejects(reveal(['retired']), denied);
        assert.equal((await reveal(['retired'], 'summary', true)).rows[0].contact, '0200001111');
        for (const id of ['external', 'missing', 'blocked', 'unassigned']) {
            await assert.rejects(reveal(['own', id], 'summary', true), denied);
        }
        for (const ids of [[], ['own', 'own'], ['nested/id'], Array.from({ length: 101 }, (_, i) => String(i))]) {
            await assert.rejects(reveal(ids), (error: any) => error.code === 'invalid-argument');
        }
        await assert.rejects(reveal(['own'], 'summary', false, 'cy-preview-check', {
            devPreview: true, previewActorUid: 'office', previewTargetUid: 'leader', previewDevRole: 'dev',
            previewExpiresAt: Math.floor(Date.now() / 1000) + 120,
        }), denied);
        for (const uid of ['pending', 'unlinked', 'missing', 'worker']) {
            await assert.rejects(reveal(['own'], 'summary', false, uid), denied);
            await assert.rejects(call('worker_summary_directory', uid), (error: any) => error.code === 'permission-denied');
        }
        await db.doc('teams/b').update({ companyId: 'external' });
        await assert.rejects(reveal(['other']), denied);
        assert.deepEqual((await call('worker_summary_directory')).rows[0].workers.map((worker: any) => worker.id), ['leader', 'own']);
        await db.doc('users/leader').update({ status: 'blocked' });
        await assert.rejects(reveal(['own']), denied);
        await assert.rejects(call('worker_summary_directory'), (error: any) => error.code === 'permission-denied');
        await assert.rejects(getTeamScopedData.run({ collection: 'worker_summary_directory' }, {} as any), (error: any) => error.code === 'unauthenticated');
    } finally {
        await Promise.all(Object.keys(fixtures).map(path => db.doc(path).delete()));
        await app.delete();
    }
});
