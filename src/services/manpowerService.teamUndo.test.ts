import { runTransaction, Timestamp } from 'firebase/firestore';
import { manpowerService } from './manpowerService';
import { databaseLogService } from './databaseLogService';

jest.mock('../config/firebase', () => ({ db: {}, auth: {}, storage: {} }));
jest.mock('./workerFirestoreService', () => ({ workerFirestoreService: {} }));
jest.mock('./teamScopedReadService', () => ({}));
jest.mock('./databaseLogService', () => ({ databaseLogService: { safeCreateLog: jest.fn() } }));
jest.mock('./identityDocumentLogService', () => ({}));
jest.mock('../utils/devAdminSession', () => ({ isDevAdminSessionEnabled: () => false }));
jest.mock('firebase/firestore', () => ({
    ...jest.requireActual('firebase/firestore'),
    runTransaction: jest.fn(),
    doc: (_db: unknown, collection: string, id: string) => collection + '/' + id,
    deleteField: () => 'DELETE_FIELD'
}));

const change = () => manpowerService.changeWorkerTeam('one', 'old', {
    teamId: 'new', teamName: '새 팀', color: '#abcdef', companyId: 'new-company', salaryModel: '일급제'
});
const row = { teamId: 'old', teamName: '이전 팀', companyId: 'old-company', accountNumber: 'untouched' };
function database() {
    const state: Record<string, unknown> = { ...row };
    const update = jest.fn((_ref, patch) => Object.assign(state, patch));
    const get = jest.fn(async (ref: string) => ref === 'workers/one'
        ? { data: () => ({ ...state }) } : { exists: () => ref === 'teams/old' });
    (runTransaction as jest.Mock).mockImplementation((_db, callback) => callback({ get, update }));
    return { state, update };
}

beforeEach(() => { jest.clearAllMocks(); });

it('되돌리기는 원래 소속만 복원하고 없던 색상은 제거하며 계좌는 쓰지 않는다', async () => {
    const { state, update } = database();
    const undo = await change();
    expect(state.teamId).toBe('new');
    expect(await undo?.()).toBe(true);
    expect(state).toMatchObject({ ...row, color: 'DELETE_FIELD' });
    for (const [, patch] of update.mock.calls) expect(patch).not.toHaveProperty('accountNumber');
    expect(databaseLogService.safeCreateLog).toHaveBeenCalledTimes(2);
    expect(await undo?.()).toBe(false);
    expect(update).toHaveBeenCalledTimes(2);
});

it('선택 전 또는 변경 후 다른 창에서 갱신한 작업자는 덮어쓰지 않는다', async () => {
    const { state, update } = database();
    state.teamId = 'someone-else';
    expect(await change()).toBeNull();
    expect(update).not.toHaveBeenCalled();
    state.teamId = 'old';
    const undo = await change();
    state.updatedAt = Timestamp.fromMillis(1);
    expect(await undo?.()).toBe(false);
    expect(state.teamId).toBe('new');
    expect(update).toHaveBeenCalledTimes(1);
    expect(databaseLogService.safeCreateLog).toHaveBeenCalledTimes(1);
});
