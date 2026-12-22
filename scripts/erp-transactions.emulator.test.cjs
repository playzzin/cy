const assert = require('node:assert/strict');
const { test } = require('node:test');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { compileFunction } = require('node:vm');
const ts = require('typescript');
const admin = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const client = require('firebase/app');
const firestore = require('firebase/firestore');

// Exercise the browser transactions against the real rules, without initializing
// the app's Firebase config or connecting to an Auth service.
function service(file, db) {
  const filename = path.resolve(__dirname, '../src/services', file + '.ts');
  const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  });
  const exports = {};
  compileFunction(outputText, ['exports', 'require'], { filename })(exports, name => {
    if (name === 'firebase/firestore') return firestore;
    if (name === '../config/firebase') return { db };
    if (name === '../utils/officeTeamSettlement') return service(name, db);
    if (name === './teamScopedReadService') return { usesTeamScopedReads: async () => false };
    throw new Error('Unexpected service dependency: ' + name);
  });
  return exports;
}

test('가상 급여와 정산을 Firestore 클라이언트 트랜잭션으로 검증한다', async t => {
  const host = /^127\.0\.0\.1:(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST || '');
  assert.ok(host, 'This test requires a loopback Firestore emulator.');
  const projectId = 'demo-cy-daily-edit';
  const uid = 'fixture-manager-' + process.pid;
  const yearMonth = '2026-10';
  const teamId = 'fixture-' + process.pid;
  const actor = { uid, name: '가상 관리자' };
  const server = admin.initializeApp({ projectId });
  const seed = getFirestore(server);
  const app = client.initializeApp({ projectId, apiKey: 'demo-only' });
  const db = firestore.getFirestore(app);
  firestore.connectFirestoreEmulator(db, '127.0.0.1', Number(host[1]), { mockUserToken: { sub: uid } });
  t.after(async () => {
    await client.deleteApp(app);
    await admin.deleteApp(server);
  });
  await seed.doc('users/' + uid).set({ role: 'admin', status: 'active' });
  const { monthlyPayrollSettlementService: payroll } = service('monthlyPayrollSettlementService', db);
  const { officeService: office, stageTeamFee } = service('officeService', db);

  await t.test('두 번째 초안만 바뀌어도 첫 번째 초안까지 상태 전환을 취소한다', async () => {
    const drafts = [teamId, teamId + '-2'].map(id => ({
      id: yearMonth + '__' + id, runStatus: 'draft', draftRevision: 1,
    }));
    const refs = drafts.map(row => seed.doc('monthly_payroll_settlements/' + row.id));
    await Promise.all(refs.map((ref, i) => ref.set(drafts[i])));
    await refs[1].update({ draftRevision: 2 });
    await assert.rejects(payroll.transitionRunStatus(drafts, 'reviewed', actor), /다시 조회/);
    assert.equal((await refs[0].get()).get('runStatus'), 'draft');
    drafts[1].draftRevision = 2;
    await payroll.transitionRunStatus(drafts, 'reviewed', actor);
    assert.equal((await refs[1].get()).get('runStatus'), 'reviewed');
    await assert.rejects(payroll.transitionRunStatus(drafts, 'confirmed', actor), /다시 조회/);
  });

  const id = 'team_settlement_' + yearMonth + '__' + teamId;
  const config = seed.doc('system_configs/' + id);
  const data = JSON.stringify({ revision: 1, yearMonth, teamId });
  await config.set({ data });
  await t.test('동일한 잔액의 동시 지급 2건 중 1건만 반영하고 유보금 변경 시 다음 지급을 차단한다', async () => {
    const reserveId = 'office_team_settlement_reserve_' + yearMonth + '__' + teamId;
    const checks = await office.getTeamSettlementConfigs(yearMonth);
    assert.deepEqual(checks.find(row => row.id === id), { id, data });
    const entry = {
      mode: 'payout', yearMonth, teamId, recorded: 0, outstanding: 20000,
      amount: 10000, date: yearMonth + '-25', description: '시험 지급',
      configChecks: [{ id, data }, { id: reserveId, data: undefined }],
    };
    const results = await Promise.allSettled([office.recordTeamTransaction(entry), office.recordTeamTransaction(entry)]);
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    const failed = results.find(row => row.status === 'rejected');
    assert.match(failed.reason.message, /이미 등록/);
    const reserve = { teamId, yearMonth, reserveTarget: 5000, expected: undefined };
    await office.saveTeamReservePolicy(reserve);
    await assert.rejects(office.saveTeamReservePolicy({ ...reserve, reserveTarget: 0 }), /변경/);
    await assert.rejects(office.recordTeamTransaction({ ...entry, recorded: 10000, outstanding: 10000 }), /변경/);
    assert.equal((await seed.collection('office_transactions').where('relatedTeamId', '==', teamId).get()).size, 1);
  });

  await t.test('이월 미수 입금은 월이 달라도 동일한 누적액에서 한 번만 반영하고 차액 입금은 허용한다', async () => {
    const entry = {
      mode: 'collection', yearMonth, teamId, recorded: 0, outstanding: 200000,
      amount: 150000, date: yearMonth + '-25', description: '가상 입금', configChecks: [{ id, data }],
    };
    const next = { ...entry, yearMonth: '2026-11', date: '2026-11-01' };
    const results = await Promise.allSettled([office.recordTeamTransaction(entry), office.recordTeamTransaction(next)]);
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    assert.match(results.find(row => row.status === 'rejected').reason.message, /이미 등록/);
    await office.recordTeamTransaction({ ...next, recorded: 150000, amount: 50000, outstanding: 50000 });
    const rows = await seed.collection('office_transactions').where('relatedTeamId', '==', teamId).get();
    const receipts = rows.docs.filter(doc => doc.get('category') === 'TEAM_DEBT_COLLECTION');
    assert.equal(receipts.length, 2);
    assert.equal(receipts.reduce((sum, doc) => sum + doc.get('amount'), 0), 200000);
  });

  await t.test('정산 확정과 해제에 따라 사무실비를 생성하고 삭제한다', async () => {
    const fee = seed.doc('office_transactions/SETTLEMENT_FEE_' + teamId + '_202610');
    const save = confirmedAt => firestore.runTransaction(db, async tx => {
      const settlement = { yearMonth, teamId, confirmedAt, updatedAt: '2026-10-25',
        deductions: [{ origin: 'office_expense', amount: 20000 }] };
      tx.set(firestore.doc(db, 'system_configs', id), { data: JSON.stringify(settlement) });
      stageTeamFee(tx, settlement);
    });
    // A generic admin is not a settlement writer. An unauthorized write must not leave an orphan fee.
    await assert.rejects(save('2026-10-25'), error => error.code === 'permission-denied');
    assert.equal((await fee.get()).exists, false);
    assert.equal((await config.get()).get('data'), data);
    await seed.doc('users/' + uid).set({ role: 'manager', status: 'active' });
    await save('2026-10-25');
    assert.equal((await fee.get()).get('amount'), 20000);
    await save(null);
    assert.equal((await fee.get()).exists, false);
  });
});

// Run the real browser edit service and callable together. Only transport,
// identity and the master lists are substituted. No application Firebase config.
test('개별 일보 편집·일괄 삭제 클라이언트와 편집 함수 통합', async t => {
  assert.match(process.env.FIRESTORE_EMULATOR_HOST || '', /^127\.0\.0\.1:\d+$/);
  const functionsRequire = require('node:module').createRequire(path.resolve(__dirname, '../functions/package.json'));
  const firebase = functionsRequire('firebase-admin');
  const app = firebase.initializeApp({ projectId: 'demo-cy-daily-edit' });
  const db = app.firestore();
  t.after(() => app.delete());
  const { dailyReportEditor } = functionsRequire('./lib/dailyReportEditor.js');
  const id = 'edits-' + process.pid + '-';
  const uid = id + 'office', team = id + 'team', site = id + 'site', worker = id + 'a', other = id + 'b';
  const day = '2026-02-01', tomorrow = '2026-02-02';
  const report = name => db.collection('daily_reports').doc(id + name);
  const setting = db.doc('erp_message_settings/daily_report');
  const profile = db.doc('users/' + uid);
  const master = (name, key) => db.collection(name).doc(key);
  const w = (workerId, manDay) => ({ workerId, name: '가상 작업자', manDay, unitPrice: 100000, teamId: team,
    status: 'attendance', privateLegacyField: 'preserve' });
  const seed = async (name, workers, date = day, fields = {}) => {
    const totalManDay = workers.reduce((sum, row) => sum + row.manDay, 0);
    await report(name).set({ date, teamId: team, siteId: site, workContent: '초기', extraField: true,
      workers, totalManDay, totalAmount: totalManDay * 100000, ...fields });
    return read(name);
  };
  const read = async name => ({ ...(await report(name).get()).data(), id: id + name });
  const direct = data => dailyReportEditor.run(data, { auth: { uid, token: {} } });
  const calls = [];
  let dropResponse = false;
  let beforeMutate;
  const send = async request => {
    const data = JSON.parse(JSON.stringify(request));
    calls.push(data);
    try {
      if (beforeMutate && data.action === 'mutate') {
        const hook = beforeMutate;
        beforeMutate = null;
        await hook();
      }
      const result = await direct(data);
      if (dropResponse && data.action === 'mutate') {
        dropResponse = false;
        throw new Error('lost response');
      }
      return { data: JSON.parse(JSON.stringify(result)) };
    } catch (error) {
      throw Object.assign(new Error(error.message), { code: 'functions/' + error.code });
    }
  };
  const updateNotices = [];
  const imports = {
    '../utils/swal': { toast: { updated: target => updateNotices.push(target) } },
    '../config/firebase': { functions: {} },
    'firebase/firestore': {},
    'firebase/functions': { httpsCallable: (_, name) => { assert.equal(name, 'dailyReportEditor'); return send; } },
    './teamScopedReadService': {}, './dailyReportFirestoreService': {},
    './siteService': { siteService: { getSites: async () => [{ id: site + '2', name: '이동 현장', siteType: '직영' }] } },
    './teamService': { teamService: { getTeams: async () => [] } },
    './companyService': { companyService: { getCompanies: async () => [] } },
  };
  function load(name) {
    if (Object.hasOwn(imports, name)) return imports[name];
    assert.ok(['./dailyReportService', './dailyReportEdits', '../utils/payType',
      '../utils/dateNormalization', '../utils/dailyReportSiteSnapshot'].includes(name), name);
    const filename = path.resolve(__dirname, '../src/services', name + '.ts');
    const { outputText } = ts.transpileModule(readFileSync(filename, 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    });
    const exports = {};
    compileFunction(outputText, ['exports', 'require'], { filename })(exports, load);
    imports[name] = exports;
    return exports;
  }
  const { dailyReportService: service } = load('./dailyReportService');
  const logRows = async name => (await db.collection('daily_report_logs').where('reportId', '==', id + name).get()).docs;
  const effects = async (name, count) => {
    const logs = await logRows(name);
    assert.equal(logs.length, count);
    for (const log of logs) {
      assert.deepEqual((await db.doc('erp_messages/' + log.id).get()).get('recipientIds'), [uid]);
      assert.equal((await db.doc('audit_logs/' + log.id).get()).get('action'), 'MESSAGE_AUTOMATION_SENT');
    }
    return logs;
  };
  const totals = () => Promise.all([master('workers',worker), master('workers',other), master('teams',team),
    master('sites',site), master('sites',site + '2')].map(async ref => (await ref.get()).get('totalManDay')));
  await profile.set({ status: 'active', role: 'office' });
  await setting.set({ enabled: true, recipientScope: 'users', recipientIds: [uid, uid] });
  for (const [collection, key, totalManDay] of [['workers',worker,1], ['workers',other,2],
    ['teams',team,3], ['sites',site,3], ['sites',site + '2',0]]) {
    await master(collection, key).set({ totalManDay });
  }

  await t.test('작업자와 헤더를 한 번에 바꾸고 같은 요청 재전송과 응답 유실 후 반복을 구분한다', async () => {
    const a = await seed('a', [w(worker, 1), w(other, 2)]);
    const before = await direct({ action: 'open', date: day });
    const target = { reportId: a.id, workerId: worker, workerIndex: 0, updates: { manDay: 1.5 } };
    const change = { workerUpdates: [target], reportUpdates: [{ reportId: a.id, updates: { weather: '비' } }] };
    dropResponse = true;
    await assert.rejects(service.applyReportEdits({ ...change, originalReports: [a] }), /다시 조회/);
    const request = calls.at(-1);
    assert.equal(request.edits.length, 1);
    await assert.rejects(direct(request), e => e.code === 'aborted');
    await assert.rejects(service.applyReportEdits({ ...change, originalReports: [a] }), /다시 조회/);
    await service.applyReportEdits(change);
    const stored = await read('a');
    assert.equal(stored.workers[1].privateLegacyField, 'preserve');
    assert.equal(stored.extraField, true);
    assert.equal(stored.weather, '비');
    assert.equal(stored.totalAmount, 350000);
    assert.deepEqual(await totals(), [1.5, 2, 3.5, 3.5, 0]);
    const [log] = await effects('a', 1);
    assert.equal(log.get('before.totalAmount'), 300000);
    assert.equal(log.get('after.totalAmount'), 350000);
    assert.equal(log.get('workerChanges.updated').length, 1);
    await assert.rejects(direct({ action: 'replace', date: day, version: before.version, reports: [], deleteIds: [a.id] }),
      e => e.code === 'aborted');
  });

  await t.test('현장·날짜 이동은 양쪽 날짜 버전과 두 현장만 갱신하고 이전 버전 편집을 차단한다', async () => {
    const before = await Promise.all([day, tomorrow].map(date => direct({ action: 'open', date })));
    await service.updateReport(id + 'a', { date: tomorrow, siteId: site + '2', siteName: '이동 현장' });
    assert.deepEqual(updateNotices, ['일보']);
    const after = await Promise.all([day, tomorrow].map(date => direct({ action: 'open', date })));
    assert.ok(after.every((session, index) => session.version !== before[index].version));
    assert.deepEqual(await totals(), [1.5, 2, 3.5, 0, 3.5]);
    const moved = await read('a');
    assert.equal(moved.date, tomorrow);
    assert.equal(moved.workers[0].siteType, '직영');
    await effects('a', 2);
  });

  await t.test('두 날짜의 빈 일보와 작업자 삭제는 누계 대상 부재·원본 충돌에서 모두 취소한다', async () => {
    const a = await read('a');
    const b = await seed('empty', []);
    const edits = { workerDeletes: [{ reportId: a.id, workerId: worker, workerIndex: 0 }],
      emptyReportIds: [b.id], originalReports: [a,b], source: 'dailyReportBulkDelete' };
    await master('workers',worker).delete();
    await assert.rejects(service.applyReportEdits(edits), /누계/);
    assert.equal((await read('a')).workers.length, 2);
    assert.equal((await report('empty').get()).exists, true);
    await effects('a', 2);
    await effects('empty', 0);
    await master('workers',worker).set({ totalManDay: 1.5 });
    beforeMutate = () => report('empty').update({ workContent: '다른 창' });
    await assert.rejects(service.applyReportEdits(edits), /다시 조회/);
    assert.equal(beforeMutate, null);
    assert.equal((await read('empty')).workContent, '다른 창');
    assert.equal((await read('a')).workers.length, 2);
    assert.deepEqual(await totals(), [1.5, 2, 3.5, 0, 3.5]);
    await effects('a', 2);
    await effects('empty', 0);
    const result = await service.applyReportEdits({ ...edits, originalReports: [a, await read('empty')] });
    assert.equal(result.deletedReportCount, 1);
    assert.equal(result.deletedWorkerCount, 1);
    assert.equal(result.updatedReportCount, 1);
    assert.equal((await report('empty').get()).exists, false);
    assert.deepEqual(await totals(), [0, 2, 2, 0, 2]);
    await effects('empty', 1);
    await effects('a', 3);
    await service.removeWorkerFromReport(a.id, other, 0);
    assert.equal((await report('a').get()).exists, false);
    await effects('a', 4);
    assert.deepEqual(await totals(), [0, 0, 0, 0, 0]);
  });

  await t.test('동일 작업자의 첫 줄만 삭제하면 두 번째 줄의 상세와 이력이 보존된다', async () => {
    const duplicate = await seed('duplicate', [w(worker, 0.5), w(worker, 1.5)]);
    await Promise.all([master('workers',worker),master('teams',team),master('sites',site)]
      .map(ref => ref.set({ totalManDay: 2 })));
    await service.removeWorkerFromReport(duplicate.id, worker, 0, duplicate);
    assert.equal((await read('duplicate')).workers[0].manDay, 1.5);
    const [log] = await effects('duplicate', 1);
    assert.equal(log.get('workerChanges.removed')[0].before.manDay, 0.5);
    assert.equal(log.get('workerChanges.updated').length, 0);
    await assert.rejects(service.removeWorkerFromReport(duplicate.id, worker, 0, duplicate), /다시 조회/);
    assert.deepEqual(await totals(), [1.5, 0, 1.5, 1.5, 0]);
  });

  await t.test('지원 이동은 양쪽을 함께 반영하고 일괄 문서 삭제 중복·재전송에도 한 번만 차감한다', async () => {
    const source = await read('duplicate');
    const target = await seed('target', [], day, { teamId: team + '2', siteId: site + '2' });
    await assert.rejects(service.moveWorkerBetweenReports(source, target, worker, 0), /누계/);
    assert.equal((await report('duplicate').get()).exists, true);
    await effects('target', 0);
    await master('teams',team + '2').set({ totalManDay: 0 });
    await service.moveWorkerBetweenReports(source, target, worker, 0);
    await effects('duplicate', 2);
    await effects('target', 1);
    assert.deepEqual(await totals(), [1.5, 0, 0, 0, 1.5]);
    const empty = await seed('second', [], tomorrow);
    const remove = [target.id, empty.id, target.id];
    await service.deleteReports(remove);
    await service.deleteReports(remove);
    await effects('second', 1);
    await effects('target', 2);
    assert.deepEqual(await totals(), [0, 0, 0, 0, 0]);
    assert.equal((await master('teams',team + '2').get()).get('totalManDay'), 0);
  });

  await t.test('두 날짜의 일괄 변경은 문서별로 한 번만 기록하며 중복 요청과 원본 충돌을 구분한다', async () => {
    const first = await seed('left', [w(worker,0)]);
    const second = await seed('right', [w(other,0)], tomorrow);
    const targets = [
      { reportId: first.id, workerIndex: 0, workerId: worker, updates: { manDay: 1.5, unitPrice: 123456 } },
      { reportId: second.id, workerIndex: 0, workerId: other, updates: { manDay: 2, unitPrice: 0 } },
    ];
    const request = { workerUpdates: targets, originalReports: [first,second] };
    beforeMutate = () => report('right').update({ workers: [{ ...w(other,0), workContent: '다른 창' }] });
    await assert.rejects(service.applyReportEdits(request), /다시 조회/);
    await effects('left', 0);
    await effects('right', 0);
    assert.deepEqual(await totals(), [0, 0, 0, 0, 0]);
    await service.bulkUpdateWorkersInReports(targets);
    await service.bulkUpdateWorkersInReports(targets);
    assert.equal((await read('left')).totalAmount, 185184);
    assert.equal((await read('right')).totalAmount, 0);
    assert.equal((await read('right')).workers[0].workContent, '다른 창');
    assert.deepEqual(await totals(), [1.5, 2, 3.5, 3.5, 0]);
    await effects('left', 1);
    await effects('right', 1);
    await service.deleteReports([first.id,second.id], [await read('left'),await read('right')]);
    assert.deepEqual(await totals(), [0, 0, 0, 0, 0]);
    await effects('left', 2);
    await effects('right', 2);
  });

  await t.test('같은 문서의 다른 행은 동시 변경을 보존하고 같은 행의 오래된 요청은 거절한다', async () => {
    const doc = await seed('parallel', [w(worker,0),w(other,0)]);
    await Promise.all([
      service.updateWorkerInReport(doc.id, worker, { manDay: 1 }, 0),
      service.updateWorkerInReport(doc.id, other, { manDay: 2 }, 1),
    ]);
    assert.deepEqual(await totals(), [1, 2, 3, 3, 0]);
    await effects('parallel', 2);
    const origin = await read('parallel');
    const noticeCount = updateNotices.length;
    const results = await Promise.allSettled([3, 4].map(manDay =>
      service.updateWorkerInReport(doc.id, worker, { manDay }, 0, {}, origin)));
    assert.equal(results.filter(row => row.status === 'fulfilled').length, 1);
    assert.deepEqual(updateNotices.slice(noticeCount), ['일보']);
    const final = await read('parallel');
    assert.equal(final.totalManDay, final.workers[0].manDay + 2);
    assert.deepEqual(await totals(), [final.workers[0].manDay, 2, final.totalManDay, final.totalManDay, 0]);
    await effects('parallel', 3);
    const inspected = await direct({ action: 'inspect', ids: [doc.id] });
    const edit = { id: doc.id, version: inspected.records[0].version };
    await assert.rejects(direct({ action: 'mutate', edits: [{ ...edit, updates: { totalAmount: 1 } }] }),
      error => error.code === 'invalid-argument');
    await assert.rejects(direct({ action: 'mutate', edits: [{ ...edit, rows: [{index:0},{index:0}] }] }),
      error => error.code === 'invalid-argument');
    await assert.rejects(direct({ action: 'inspect', ids: ['x/other/id'] }), error => error.code === 'invalid-argument');
    await profile.update({ status: 'suspended' });
    await assert.rejects(direct({ action: 'mutate', edits: [{ ...edit, delete: true }] }), e => e.code === 'permission-denied');
    await assert.rejects(direct({ action: 'inspect', ids: [doc.id] }), e => e.code === 'permission-denied');
    assert.equal((await report('parallel').get()).exists, true);
    await effects('parallel', 3);
  });
  await setting.delete();
});
