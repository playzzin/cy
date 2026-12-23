export {};

const mockGetDocsFromServer = jest.fn();
jest.mock('../config/firebase', () => ({ db: {}, auth: {} }));
jest.mock('firebase/firestore', () => ({
    collection: (_db: unknown, name: string) => name,
    where: (field: string, op: string, ids: string[]) => ({ field, op, ids }),
    query: (name: string, filter: object) => ({ name, ...filter }),
    getDocsFromServer: (q: unknown) => mockGetDocsFromServer(q),
    Timestamp: class { static now() { return {}; } },
}));

const { workbookLedgerLogService } = require('./workbookLedgerLogService') as typeof import('./workbookLedgerLogService');

it('reads only candidate IDs in batches and accepts site edits from the active company alone', async () => {
    const ids = Array.from({ length: 31 }, (_, i) => 'entry-' + i);
    const change = { tenantKey: 'cheongyeon', entryId: ids[0], action: 'updated', before: { siteName: '이전' }, after: { siteName: '수정' } };
    mockGetDocsFromServer.mockResolvedValueOnce({ docs: [
        change, { ...change, tenantKey: 'dawon' }, { ...change, action: 'deleted' }, { ...change, before: change.after },
    ].map((data, n) => ({ id: String(n), data: () => data })) }).mockResolvedValueOnce({ docs: [] });
    expect(await workbookLedgerLogService.getSiteChanges('cheongyeon', [])).toEqual([]);
    const result = await workbookLedgerLogService.getSiteChanges('cheongyeon', [...ids, ids[0]]);
    expect(result).toEqual([expect.objectContaining(change)]);
    expect(mockGetDocsFromServer.mock.calls).toEqual([ids.slice(0, 30), ids.slice(30)].map(group => [
        { name: 'workbook_ledger_logs', field: 'entryId', op: 'in', ids: group },
    ]));
});
