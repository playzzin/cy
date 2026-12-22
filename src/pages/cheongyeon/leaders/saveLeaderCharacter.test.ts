import type { User } from 'firebase/auth';
import type { OrganizationTeam } from '../organizationModel';
import { defaultStyle } from './leaderStyle';
import { saveLeaderCharacter } from './saveLeaderCharacter';

const mockOwner = { uid: 'qa-user' } as User;
const mockUpdate = jest.fn();
const mockGet = jest.fn();
jest.mock('../../../config/firebase', () => ({ db: {}, auth: { get currentUser() { return mockOwner; } } }));
jest.mock('../../../services/teamScopedReadService', () => ({ invalidateTeamScopedCache: jest.fn() }));
jest.mock('firebase/firestore', () => ({
    doc: (_db: unknown, path: string, id: string) => path + '/' + id,
    runTransaction: (_db: unknown, run: Function) => run({ get: mockGet, update: mockUpdate }),
    deleteField: () => 'delete', serverTimestamp: () => 'timestamp',
}));

const worker = { id: 'worker', teamId: 'team', name: '가상', fileNameSaved: 'id_cards/sample.png' };
const team = { id: 'team', source: { companyId: 'co', leaderId: worker.id }, leader: worker, members: [worker] } as OrganizationTeam;
const style = defaultStyle('qa');
const character = { companyId: 'co', leaderId: worker.id, style };
const save = (signal = new AbortController().signal) => saveLeaderCharacter(team, mockOwner, style, undefined, signal);

beforeEach(() => {
    jest.clearAllMocks();
    mockGet.mockImplementation((path: string) => ({ data: () => path === 'teams/team' ? team.source : worker }));
});
it('persists only reviewed character fields and no source metadata', async () => {
    await expect(save()).resolves.toEqual(character);
    expect(mockUpdate).toHaveBeenCalledWith('teams/team', { leaderCharacter: character, updatedAt: 'timestamp' });
});
it.each([
    { leaderId: 'replaced' }, { companyId: 'another-company' }, { status: 'closed' }, { leaderCharacter: character },
])('refuses to overwrite concurrent changes %j', async changed => {
    mockGet.mockReturnValueOnce({ data: () => ({ ...team.source, ...changed }) });
    await expect(save()).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();
});
it.each([{ status: '퇴사' }, { teamId: 'other' }, { fileNameSaved: 'id_cards/changed.png' }])('refreshes the selected worker before saving %j', async changed => {
    mockGet.mockReturnValueOnce({ data: () => team.source }).mockReturnValueOnce({ data: () => ({ ...worker, ...changed }) });
    await expect(save()).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();
});
it('cancels on company changes or session loss', async () => {
    const controller = new AbortController();
    controller.abort();
    await expect(save(controller.signal)).rejects.toThrow();
    await expect(saveLeaderCharacter(team, {} as User, style, undefined, new AbortController().signal)).rejects.toThrow();
    expect(mockUpdate).not.toHaveBeenCalled();
});
it('removes only the current saved design without loading the picture', async () => {
    mockGet.mockReturnValueOnce({ data: () => ({ ...team.source, leaderCharacter: character }) });
    await saveLeaderCharacter(team, mockOwner, null, character, new AbortController().signal);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockUpdate).toHaveBeenCalledWith('teams/team', { leaderCharacter: 'delete', updatedAt: 'timestamp' });
});
