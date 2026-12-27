import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { aggregateActivity, isCompanySite, koreaDate, publishActivity } from './companyActivity';

const internal = { companyName: '㈜청연이엔지', siteType: '직영' };
const date = '2026-04-11';
const worker = { workerId: 'unique-worker', name: '비공개', unitPrice: 123456, manDay: 0.5 };
const report = { date, siteId: 'site-a', teamId: 'team-1', companyName: '계약 상대', workers: [worker] };
const single = { date, workers: 1, sites: 1, teams: 1, reports: 1, manDays: .5 };

test('청연 내부 현장에만 연결하고 한국 자정을 기준으로 날짜를 나눈다', () => {
    assert(isCompanySite(internal));
    assert(!isCompanySite({ ...internal, partnerName: '외부' }));
    assert(!isCompanySite({ ...internal, siteType: '외부팀' }));
    assert(!isCompanySite({ companyName: '다른 회사' }));
    assert.equal(koreaDate(Date.parse('2026-12-31T14:59:59Z')), '2026-12-31');
    assert.equal(koreaDate(Date.parse('2026-12-31T15:00:00Z')), '2027-01-01');
});

test('공개 통계는 일별 중복 인원을 한 번만 세고 출역 공수를 합산하며 원본 필드를 포함하지 않는다', () => {
    const days = aggregateActivity([report, {
        ...report, teamId: 'team-2', siteId: 'site-b', workers: [worker, { ...worker, workerId: 'second', manDay: 1.2 }],
    }, { ...report, date: '2026-04-10' }], new Set(['site-a', 'site-b']), '2026-01-01', date);
    assert.deepEqual(days, [{ ...single, date: '2026-04-10' }, { date, workers: 2, sites: 2, teams: 2, reports: 2, manDays: 2.2 }]);
});

test('결근, 무공수, 팀 배정, 삭제, 타사, 잘못된 날짜, 미래 일보는 실적으로 집계하지 않는다', () => {
    const rows = [
        { siteId: 'site-z' }, { date: '2026-04-12' }, { date: '2026-02-30' }, { date: '2025-12-31' },
        { deletedAt: true }, { isDeleted: true }, { workers: [] },
        { workers: [{ ...worker, status: 'absent' }, { ...worker, manDay: 0 }, { ...worker, manDay: -1 },
            { ...worker, workerId: '', role: '팀' }, { ...worker, manDay: Infinity }] },
    ].map(patch => ({ ...report, ...patch }));
    assert.deepEqual(aggregateActivity(rows, new Set(['site-a']), '2026-01-01', date), []);
});

test('Firestore: 새 일보, 재시도, 동시 수정, 날짜 이동, 삭제와 현장 소속 재집계를 반영한다',
    { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
        assert.equal(process.env.GCLOUD_PROJECT, 'demo-company-activity');
        assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^(localhost|127\.0\.0\.1):\d+$/);
        const admin = await import('firebase-admin');
        const app = admin.initializeApp({ projectId: 'demo-company-activity' });
        const db = app.firestore();
        const site = db.doc('sites/site-a'), src = db.doc('daily_reports/test'), second = db.doc('daily_reports/test2');
        const output = db.doc('company_activity_public/summary');
        const now = Date.parse('2026-04-11T03:00:00Z');
        const refresh = (dates?: string[]) => publishActivity(db, dates, now);
        const read = async () => (await output.get()).get('days');
        const earlier = '2026-04-10';
        try {
            await site.set(internal);
            await src.set(report);
            await refresh();
            assert.deepEqual(await read(), [single]);
            await refresh([date, date]);
            assert.deepEqual(await read(), [single]);
            await src.update({ date: earlier });
            await refresh([date, earlier]);
            assert.deepEqual(await read(), [{ ...single, date: earlier }]);
            await src.update({ workers: [{ ...worker, manDay: 1 }] });
            await second.set(report);
            await Promise.all([refresh([date]), refresh([earlier])]);
            assert.deepEqual(await read(), [{ ...single, date: earlier, manDays: 1 }, single]);
            await second.delete();
            await refresh([date]);
            assert.deepEqual(await read(), [{ ...single, date: earlier, manDays: 1 }]);
            await site.update({ siteType: '외부팀' });
            await refresh();
            assert.deepEqual(await read(), []);
        } finally {
            await Promise.all([src.delete(), second.delete(), site.delete(), output.delete()]);
            await app.delete();
        }
    });
