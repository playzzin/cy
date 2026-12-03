import { getCountFromServer, getDocsFromServer } from 'firebase/firestore';
import { getDataConsolePage } from './dataConsoleService';
import { getTeamScopedRows } from './teamScopedReadService';

jest.mock('../config/firebase', () => ({ db: {} }));
jest.mock('./teamScopedReadService', () => ({ getTeamScopedRows: jest.fn() }));
jest.mock('firebase/firestore', () => ({
    collection: (_db: unknown, name: string) => name,
    documentId: () => 'id',
    orderBy: (field: string) => ({ field }),
    startAfter: (cursor: string) => ({ cursor }),
    limit: (size: number) => ({ size }),
    query: (name: string, ...constraints: object[]) => ({ name, ...Object.assign({}, ...constraints) }),
    getCountFromServer: jest.fn(),
    getDocsFromServer: jest.fn(),
}));

beforeEach(() => {
    jest.resetAllMocks();
    jest.mocked(getTeamScopedRows).mockResolvedValue(null);
});

it('1,000건 이후도 서버 커서로 누락·중복 없이 조회하고 첫 페이지에서만 전체를 집계한다', async () => {
    const ids = Array.from({ length: 1203 }, (_, index) => String(index + 1).padStart(4, '0'));
    (getCountFromServer as jest.Mock).mockResolvedValue({ data: () => ({ count: ids.length }) });
    (getDocsFromServer as jest.Mock).mockImplementation(async ({ cursor, size }) => {
        const page = ids.slice(cursor ? ids.indexOf(cursor) + 1 : 0).slice(0, size);
        return { size: page.length, docs: page.map(id => ({ id, data: () => ({ id: 'legacy-id', date: '2026-12-01' }) })) };
    });

    const first = await getDataConsolePage('daily_reports');
    expect(first).toMatchObject({ total: 1203, nextCursor: '0200' });
    let cursor = first.nextCursor;
    const loaded = first.rows.map(row => row.id);
    while (cursor) {
        const page = await getDataConsolePage('daily_reports', cursor);
        loaded.push(...page.rows.map(row => row.id));
        cursor = page.nextCursor;
    }
    expect(loaded).toEqual(ids);
    expect(getCountFromServer).toHaveBeenCalledTimes(1);
    expect(getDocsFromServer).toHaveBeenCalledTimes(7);
    expect(getDocsFromServer).toHaveBeenNthCalledWith(2, { name: 'daily_reports', field: 'id', cursor: '0200', size: 201 });
});

it('팀 권한으로 허용된 목록을 조회할 때 전체 컬렉션에 접근하지 않는다', async () => {
    const rows = Array.from({ length: 201 }, (_, index) => ({ id: String(index).padStart(3, '0') })).reverse();
    jest.mocked(getTeamScopedRows).mockResolvedValue(rows);
    const first = await getDataConsolePage('daily_reports');
    expect(first).toMatchObject({ nextCursor: '199', total: 201 });
    expect(await getDataConsolePage('daily_reports', first.nextCursor!)).toMatchObject({ rows: [{ id: '200' }], nextCursor: null });
    expect(getDocsFromServer).not.toHaveBeenCalled();
    expect(getCountFromServer).not.toHaveBeenCalled();
});
