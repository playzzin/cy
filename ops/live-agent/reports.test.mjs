import { test } from 'node:test';
import assert from 'node:assert/strict';
import { account, allowedViews, labels, period, initial, interpret, projectReport, summarize, reportReadError } from './reports.mjs';
import { createServer } from './server.cjs';

const base = '2027-01-04', all = Object.keys(labels), previous = initial('team', base);
const data = (id, options = {}) => projectReport(id, {
  date: '2026-12-30', teamId: 't1', teamName: '1팀', siteId: 's1', siteName: '가상A',
  status: 'confirmed', workers: [{ workerId: 'w1', name: '비공개', manDay: 1, unitPrice: 190000, phone: '비공개' },
    { workerId: 'w2', teamId: 't2', teamName: '2팀', manDay: 0.5 }],
  ...options,
}, previous);
const rows = [...data('a'), ...data('b', { siteId: 's2', siteName: '가상B', status: undefined })];
const parse = (q, prev = previous) => interpret(q, prev, all, rows, base);

test('position must be active and unambiguous, even if the account has extra labels', () => {
  const roles = [{ id: 'staff', name: '사무실' }];
  const p = { status: 'active', position: 'pos_staff', additionalPositions: ['admin'] };
  assert.equal(account(p, roles), roles[0]);
  for (const patch of [{ isActive: false }, { status: 'inactive' }, { disabled: true }, { position: 'other' }, { deletedAt: 1 }])
    assert.equal(account({ ...p, ...patch }, roles), null);
  assert.equal(account(p, roles.concat(roles)), null);
});
test('only visible report menus are allowed', () => {
  const daily = { path: '/reports/daily?tab=list' };
  assert.deepEqual(allowedViews([{ sub: [daily] }]), all);
  for (const rule of [{ hidden: true }, { disabled: true }, { hide: true }, { isActive: false }, { roles: ['a'] }])
    assert.deepEqual(allowedViews([{ ...rule, sub: [daily] }]), []);
  assert.deepEqual(allowedViews([{ path: '/reports/team-personnel-status' }]), ['team']);
  assert.throws(() => interpret('현장별 공수', previous, ['team'], rows, base));
});
test('query dates across KST year and leap year boundaries', () => {
  assert.deepEqual(period('지난주', base), { from: '2026-12-28', to: '2027-01-03' });
  assert.deepEqual(period('지난달', '2024-03-17'), { from: '2024-02-01', to: '2024-02-29' });
  assert.equal(parse('2026년 12월 팀별 공수 보여줘').to, '2026-12-31');
  assert.equal(parse('이번달 팀별 공수만').from, '2027-01-01');
  assert.equal(parse('어제 출역일보').from, '2027-01-03');
  assert.equal(parse('지난주 일자별 공수').view, 'day');
});
test('exclude canceled, practice, deleted and out-of-range data', () => {
  for (const patch of [{ status: 'cancelled' }, { status: 'REJECTED' }, { isDeleted: true },
    { deletedAt: 1 }, { practice: 'demo' }, { date: '2026-11-30' }]) assert.equal(data('bad', patch), null);
  assert.equal(data('c', { workers: [{ deletedAt: 1, manDay: 12 }] }).length, 0);
  assert.doesNotMatch(JSON.stringify(rows), /비공개|190000|phone/);
});
test('count unique workers, source reports and confirmed reports without double counting', () => {
  for (const view of all) {
    const { total } = summarize(rows, { ...previous, view });
    assert.equal(total.reports.size, 2);
    assert.equal(total.units, 30000);
    assert.equal(total.people.size, 2);
    assert.equal(total.unconfirmed.size, 1);
  }
  assert.equal(summarize(rows, parse('확정 일보')).total.units, 15000);
  assert.equal(summarize(rows, parse('1팀만 보여줘')).total.units, 20000);
  assert.equal(summarize(rows, { ...previous, sites: ['s1'], teams: ['t2'] }).total.units, 5000);
});
test('follow-ups preserve the exact ID and period, reject ambiguous filters', () => {
  const pair = parse('그중 1팀이랑 2팀만 보여줘');
  const one = parse('2팀은 빼줘', pair);
  assert.deepEqual(one.teams, ['t1']);
  assert.equal(one.from, previous.from);
  assert.throws(() => parse('그중 2팀만', one));
  assert.throws(() => parse('1팀도 빼줘', one));
  const dup = rows.concat(data('other', { teamId: 't3' }));
  assert.throws(() => interpret('1팀만', previous, all, dup, base));
  assert.equal(new Set(summarize(dup, previous).teamNames.values()).size, 3);
  for (const q of ['2팀 말구', '지난주와 이번달', '새 현장 등록', '메일로 전송', '급여 확정해', '삭제', '엑셀 저장', '누구야'])
    assert.throws(() => parse(q));
});
test('missing values remain unknown, not zero', () => {
  const summary = opts => summarize(data('x', opts), previous).total;
  assert.equal(summary({ workers: [] }).unknown, 1);
  assert.equal(summary({ workers: [], totalManDay: 0 }).unknown, 0);
  assert.equal(summary({ workers: [{ manDay: '  ' }] }).unknown, 1);
  assert.equal(summary({ workers: [], totalManDay: 1.25 }).partial, true);
});
test('scope, permission, session and transport errors are distinct and do not echo server details', () => {
  assert.match(reportReadError('functions/permission-denied', true), /소속 팀과 작업자/);
  assert.match(reportReadError('permission-denied', false), /현재 직책/);
  assert.match(reportReadError('functions/unauthenticated', true), /로그인/);
  assert.match(reportReadError('unavailable', false), /인터넷/);
  assert.match(reportReadError('functions/deadline-exceeded', true), /인터넷/);
  assert.doesNotMatch(reportReadError('secret-detail', true), /secret-detail/);
});
for (const port of [3017, 3000]) test('loopback viewer rejects writes, other hosts and demo queries on ' + port, async t => {
  const server = createServer(Buffer.from('test'), port);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const { request } = await import('node:http');
  const get = (path, method = 'GET', host = 'localhost:' + port) => new Promise((resolve, reject) => {
    request({ hostname: '127.0.0.1', port: server.address().port, path, method, headers: { host } }, res => {
      res.resume();
      resolve(res);
    }).on('error', reject).end();
  });
  const ok = await get('/reports/ai-workspace');
  assert.equal(ok.statusCode, 200);
  const csp = ok.headers['content-security-policy'];
  assert.match(csp, /Firestore\/Listen\/channel/);
  assert.deepEqual(csp.match(/cloudfunctions\.net\/[^ ;]+/g), ['cloudfunctions.net/getTeamScopedData', 'cloudfunctions.net/listGeminiUsageLogs', 'cloudfunctions.net/geminiGateway']);
  assert.doesNotMatch(csp, /Write|Commit|generativelanguage|aiAgentWorkHub/);
  assert.equal((await get('/reports/ai-workspace?agentDemo=dev')).statusCode, 404);
  assert.equal((await get('/app.js', 'GET', 'localhost:' + (port === 3017 ? 3000 : 3017))).statusCode, 403);
  if (port === 3000) {
    for (const entry of ['/login', '/reports/ai-workspace/', '/reports/ai-workspace?hub=agent&flow=2'])
      assert.equal((await get(entry)).headers.location, '/reports/ai-workspace');
  }
  assert.equal((await get('/app.js', 'GET', 'bad.example')).statusCode, 403);
  assert.equal((await get('/login', 'POST')).statusCode, 405);
  assert.equal((await get('/../.env')).statusCode, 404);
});

test('team-only monthly comparison needs explicit visible menus and a whole month', async () => {
  const { allowedBills } = await import('./reports.mjs');
  const rights = allowedBills([{ path: '/support/accommodation' }, { path: '/support/vehicles' },
    { hidden: true, path: '/support/cards' }]);
  const request = q => interpret(q, previous, all, rows, base, rights);
  assert.deepEqual(request('지난달 팀별 공수와 숙소·차량 청구액을 한 표로 보여줘').bills, ['room', 'vehicle']);
  assert.throws(() => request('지난달 카드 청구 내역 보여줘'));
  assert.throws(() => request('지난주 숙소 청구 보여줘'));
  assert.throws(() => request('현장별 숙소 청구 보여줘'));
  assert.throws(() => request('지난달 숙소 청구액을 엑셀로 저장해줘'));
});
test('billing counts retain 0, ignore personal and canceled data, do not mix names or months', async () => {
  const { billHeaders, billTotals } = await import('./reports.mjs');
  const invoice = (id, d) => ({ id, data: { teamName: '동명', teamId: 'a', status: 'CONFIRMED',
    yearMonth: '2026-12', issuedToType: 'team', totalAmount: 400, ...d } });
  const headers = billHeaders([invoice('1', {}), invoice('2', { teamId: 'b', totalAmount: 0 }),
    invoice('3', { issuedToType: 'worker' }), invoice('4', { status: 'CANCELLED' }),
    invoice('5', { yearMonth: '2026-11' }), invoice('6', { status: 'draft', totalAmount: 100 })], '2026-12');
  assert.equal(headers.length, 3);
  const bills = billTotals(headers, undefined, false);
  assert.equal(bills.get('a').amount, 500);
  assert.equal(bills.get('b').amount, 0);
  assert.equal(bills.get('c'), undefined);
  assert.equal(billTotals(headers, undefined, true).get('a').amount, 400);
  const rooms = billTotals(headers, [{ data: { billingDocumentId: '1', amount: 9000 } },
    { data: { billingDocument: { id: '1' }, amount: 6000 } },
    { data: { billingDocumentId: '1', amount: 3000, status: 'cancelled' } }], true);
  assert.equal(rooms.get('a').amount, 15000);
  assert.equal(rooms.get('b').unknown, true);
});
