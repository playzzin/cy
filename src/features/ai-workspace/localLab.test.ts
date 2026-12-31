import { reauthenticateWithCredential, signInWithEmailAndPassword } from 'firebase/auth';
import { rawAuth } from '../../config/firebaseAuth';
import { startLabSession } from './localLab';

jest.mock('firebase/auth', () => ({
  EmailAuthProvider: { credential: (email: string) => ({ email }) },
  reauthenticateWithCredential: jest.fn(),
  signInWithEmailAndPassword: jest.fn(),
}));
jest.mock('../../config/firebaseAuth', () => ({
  rawAuth: {
    app: { options: { apiKey: 'localAgentTestKey', projectId: 'cy-erp-staging-9c1e4' } },
    emulatorConfig: { host: '127.0.0.1', port: 9099 },
    authStateReady: jest.fn(),
    currentUser: null,
  },
}));
jest.mock('../../utils/devAdminSession', () => ({ disableDevAdminSession: jest.fn(), isDevAdminSessionEnabled: () => false }));
const auth = rawAuth as unknown as {
  currentUser: null | { uid: string; email: string };
  emulatorConfig: { host: string };
};
const workerUrl = '/reports/ai-workspace?workerRequest=team';
const fixture = { uid: 'cy-agent-demo-dev', email: 'agent-dev@example.test' };

beforeEach(() => {
  jest.clearAllMocks();
  auth.currentUser = fixture;
  auth.emulatorConfig.host = '127.0.0.1';
  window.history.replaceState(null, '', workerUrl);
});

it('refreshes a matching lab link without signing in again and preserves the requested routine', async () => {
  window.history.replaceState(null, '', '/reports/ai-workspace?agentDemo=dev&routine=daily');
  await startLabSession();
  expect(reauthenticateWithCredential).toHaveBeenCalledWith(fixture, { email: fixture.email });
  expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  expect(window.location.search).toBe('?routine=daily');
  expect(localStorage.getItem('cy_user_cy-agent-demo-dev_cy_current_position')).toBe('dev');
});

it('opens the original request as the separate demo reviewer under the DEV position', async () => {
  window.history.replaceState(null, '', '/reports/ai-workspace?agentDemo=reviewer&routine=consult&case=fixture');
  const uid = 'cy-agent-demo-reviewer';
  jest.mocked(signInWithEmailAndPassword).mockResolvedValueOnce({ user: { uid } } as any);
  await startLabSession();
  expect(signInWithEmailAndPassword).toHaveBeenCalledWith(rawAuth, 'agent-reviewer@example.test', expect.any(String));
  expect(window.location.search).toBe('?routine=consult&case=fixture');
  expect(localStorage.getItem('cy_user_' + uid + '_cy_current_position')).toBe('dev');
});

it('signs in when the lab link switches roles', async () => {
  window.history.replaceState(null, '', workerUrl + '&agentDemo=manager');
  jest.mocked(signInWithEmailAndPassword).mockResolvedValueOnce({ user: { uid: 'cy-agent-demo-manager' } } as any);
  await startLabSession();
  expect(reauthenticateWithCredential).not.toHaveBeenCalled();
  expect(signInWithEmailAndPassword).toHaveBeenCalledTimes(1);
  expect(localStorage.getItem('cy_user_cy-agent-demo-manager_cy_current_position')).toBe('manager');
  expect(window.location.search).toBe('?workerRequest=team');
});

it.each([
  ['dev', workerUrl],
  ['manager', '/manpower/team-worker-requests#worker-request-history'],
])('refreshes the existing %s lab account without switching user', async (role, path) => {
  window.history.replaceState(null, '', path);
  auth.currentUser = { uid: 'cy-agent-demo-' + role, email: 'agent-' + role + '@example.test' };
  await startLabSession();
  expect(rawAuth.authStateReady).toHaveBeenCalledTimes(1);
  expect(reauthenticateWithCredential).toHaveBeenCalledWith(auth.currentUser, { email: auth.currentUser.email });
  expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
  expect(window.location.href).toContain(path);
});

it('does not sign in after logout or with a mismatched identity, unrelated page or different host', async () => {
  for (const user of [null, { ...fixture, uid: 'other' }, { ...fixture, email: 'agent-leader@example.test' }]) {
    auth.currentUser = user;
    await startLabSession();
  }
  auth.currentUser = fixture;
  window.history.replaceState(null, '', '/dashboard');
  await startLabSession();
  auth.emulatorConfig.host = 'other.test';
  window.history.replaceState(null, '', workerUrl);
  await startLabSession();
  window.history.replaceState(null, '', workerUrl + '&agentDemo=dev');
  await expect(startLabSession()).rejects.toThrow('로컬 검증 서버 전용');
  expect(reauthenticateWithCredential).not.toHaveBeenCalled();
  expect(signInWithEmailAndPassword).not.toHaveBeenCalled();
});
