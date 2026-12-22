import { doc, getDocsFromServer, runTransaction } from 'firebase/firestore';
import { officeService } from './officeService';
import { usesTeamScopedReads } from './teamScopedReadService';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('./teamScopedReadService', () => ({ usesTeamScopedReads: jest.fn(), getTeamScopedRows: jest.fn() }));
jest.mock('firebase/firestore', () => ({
  doc: jest.fn(), getDocsFromServer: jest.fn(), runTransaction: jest.fn(),
  documentId: () => 'id', collection: (_db: unknown, path: string) => path,
  where: (field: string, operator: string, value: string) => ({ field, operator, value }),
  query: (path: string, lower: unknown, upper: unknown) => ({ path, lower, upper })
}));

const entry = {
  teamId: '가상팀', yearMonth: '2026-02', date: '2026-02-25', description: '테스트 등록',
  recorded: 0, outstanding: 660000, amount: 200000,
  configChecks: [{ id: 'team_settlement_2026-02__가상팀', data: 'test' }]
};

const docs = new Map<string, { data?: string; amount?: number }>();
beforeEach(() => {
  docs.clear();
  docs.set('system_configs/' + entry.configChecks[0].id, { data: 'test' });
  jest.mocked(usesTeamScopedReads).mockResolvedValue(false);
  jest.mocked(doc).mockImplementation(((_db: unknown, collection: string, id: string) => ({ path: collection + '/' + id })) as never);
  jest.mocked(runTransaction).mockImplementation(async (_db, action) => {
    // Firestore는 읽은 문서가 커밋 전 변경되면 작업 전체를 최신 값으로 재시도한다.
    for (let attempt = 0; attempt < 2; attempt++) {
      const snapshot = new Map(docs);
      const reads = new Set<string>();
      const writes = new Map<string, { data?: string; amount?: number }>();
      const result = await action({
        get: async ({ path }: { path: string }) => {
          reads.add(path);
          return { exists: () => snapshot.has(path), data: () => snapshot.get(path) };
        },
        set: ({ path }: { path: string }, data: object) => writes.set(path, data)
      } as never);
      if (Array.from(reads).some(path => docs.get(path) !== snapshot.get(path))) continue;
      writes.forEach((value, key) => docs.set(key, value));
      return result;
    }
    throw new Error('unexpected retry');
  });
});

test.each(['payout', 'collection'] as const)('%s 같은 화면의 재등록은 거절하고 재조회 후 부분 지급·입금을 허용한다', async mode => {
  await officeService.recordTeamTransaction({ ...entry, mode });
  await expect(officeService.recordTeamTransaction({ ...entry, mode, amount: 100000 })).rejects.toThrow('다시');
  await officeService.recordTeamTransaction({ ...entry, mode, recorded: 200000, outstanding: 460000, amount: 460000 });
  const rows = [...docs.entries()].filter(([path]) => path.startsWith('office_transactions/')).map(([, value]) => value);
  expect(rows.map(row => row.amount)).toEqual([200000, 460000]);
  expect(rows[0]).toMatchObject({
    category: mode === 'payout' ? 'TEAM_SETTLEMENT_PAYOUT' : 'TEAM_DEBT_COLLECTION',
    relatedTeamId: '가상팀', relatedYearMonth: '2026-02'
  });
});

test.each(['payout', 'collection'] as const)('%s 두 창의 동시 등록에서 한 건만 저장한다', async mode => {
  const results = await Promise.allSettled([
    officeService.recordTeamTransaction({ ...entry, mode, amount: 660000 }),
    officeService.recordTeamTransaction({ ...entry, mode, amount: 660000 })
  ]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(1);
  expect(results.filter(result => result.status === 'rejected')).toHaveLength(1);
  const amounts = [...docs.values()].filter(row => row.amount).map(row => row.amount);
  expect(amounts).toEqual([660000]);
});

test('잔액 초과나 재검증 후 정산 문서 변경은 저장하지 않는다', async () => {
  await expect(officeService.recordTeamTransaction({ ...entry, mode: 'payout', amount: 660001 })).rejects.toThrow();
  docs.set('system_configs/' + entry.configChecks[0].id, { data: 'changed' });
  await expect(officeService.recordTeamTransaction({ ...entry, mode: 'payout' })).rejects.toThrow('다시');
  expect(docs.size).toBe(1);
});

test.each(['collection', 'payout'] as const)('%s 서로 다른 월에서는 이월 미수만 중복 입금을 방지하고 월별 지급은 각각 허용한다', async mode => {
  const results = await Promise.allSettled([
    officeService.recordTeamTransaction({ ...entry, mode, yearMonth: '2026-01' }),
    officeService.recordTeamTransaction({ ...entry, mode, yearMonth: '2026-02' })
  ]);
  expect(results.filter(result => result.status === 'fulfilled')).toHaveLength(mode === 'collection' ? 1 : 2);
  if (mode === 'collection') {
    await officeService.recordTeamTransaction({ ...entry, mode, recorded: 200000, amount: 460000, outstanding: 460000 });
  }
  expect([...docs.values()].filter(row => row.amount).map(row => row.amount))
    .toEqual(mode === 'collection' ? [200000, 460000] : [200000, 200000]);
});

test('유보금은 조회한 설정이 그대로일 때만 저장하며 다른 팀의 키는 덮어쓰지 않는다', async () => {
  const policy = { teamId: '가상팀', yearMonth: '2026-02', reserveTarget: 120000, expected: undefined };
  await officeService.saveTeamReservePolicy(policy);
  const key = 'system_configs/office_team_settlement_reserve_2026-02_____';
  const expected = docs.get(key)?.data;
  expect(JSON.parse(expected ?? '{}')).toMatchObject({ teamId: '가상팀', reserveTarget: 120000 });
  await expect(officeService.saveTeamReservePolicy({ ...policy, reserveTarget: 0 })).rejects.toThrow('다시');
  await expect(officeService.saveTeamReservePolicy({ ...policy, expected, teamId: '다른팀' })).rejects.toThrow('다른 팀');
  await expect(officeService.saveTeamReservePolicy({ ...policy, expected, reserveTarget: NaN })).rejects.toThrow();
  expect(docs.get(key)?.data).toBe(expected);
  await officeService.saveTeamReservePolicy({ ...policy, expected, reserveTarget: 0 });
  expect(JSON.parse(docs.get(key)?.data ?? '{}').reserveTarget).toBe(0);
});

test('일반 설정 1000건 뒤의 정산·유보금까지 서버에서 필요한 범위만 빠짐없이 읽는다', async () => {
  const ids = [
    ...Array.from({ length: 1000 }, (_, index) => 'config-' + index),
    ...Array.from({ length: 1001 }, (_, index) => 'office_team_settlement_reserve_2026-02__team' + index),
    'team_settlement_2025-12__old', 'team_settlement_2026-02__test', 'team_settlement_2026-03__future',
    'team_settlement_support_rate_overrides_v1_2026-01'
  ];
  jest.mocked(getDocsFromServer).mockImplementation(async query => {
    const { lower, upper } = query as unknown as { lower: { value: string }; upper: { value: string } };
    return { docs: ids.filter(id => id >= lower.value && id < upper.value).map(id => ({ id, data: () => ({ data: id }) })) } as never;
  });
  const rows = await officeService.getTeamSettlementConfigs('2026-02');
  expect(rows).toHaveLength(1003);
  expect(rows).toContainEqual({ id: 'office_team_settlement_reserve_2026-02__team1000', data: 'office_team_settlement_reserve_2026-02__team1000' });
  expect(getDocsFromServer).toHaveBeenCalledTimes(2);
});

test('팀 제한 조회에서 유보금을 볼 수 없을 때 전체 설정으로 우회하지 않는다', async () => {
  jest.mocked(usesTeamScopedReads).mockResolvedValue(true);
  await expect(officeService.getTeamSettlementConfigs('2026-02')).rejects.toThrow();
  expect(getDocsFromServer).not.toHaveBeenCalled();
});
