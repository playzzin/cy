import { EmailAuthProvider, reauthenticateWithCredential, signInWithEmailAndPassword } from 'firebase/auth';
import { getMenuModeStorageKey } from '../../utils/menuModeStorage';
import { rawAuth } from '../../config/firebaseAuth';
import { disableDevAdminSession } from '../../utils/devAdminSession';

export async function startLabSession() {
  const url = new URL(window.location.href);
  const role = url.searchParams.get('agentDemo');
  const resume = !role && ['/reports/ai-workspace', '/manpower/team-worker-requests'].includes(url.pathname);
  if (!resume && (!role || !['dev', 'manager', 'leader', 'reviewer'].includes(role))) return;
  if (rawAuth.emulatorConfig?.host !== '127.0.0.1' || rawAuth.emulatorConfig.port !== 9099 ||
      rawAuth.app.options.apiKey !== 'localAgentTestKey' || rawAuth.app.options.projectId !== 'cy-erp-staging-9c1e4') {
    if (resume) return;
    throw new Error('가상 계정은 로컬 검증 서버 전용입니다.');
  }
  // Reuse the verified fixture across tabs. Explicit role changes still require a new sign-in.
  await rawAuth.authStateReady();
  const current = rawAuth.currentUser;
  const existingRole = /^cy-agent-demo-(dev|manager|leader|reviewer)$/.exec(current?.uid || '')?.[1];
  const reuse = current && existingRole && current.email === 'agent-' + existingRole + '@example.test' &&
      (resume || existingRole === role);
  if (!resume) disableDevAdminSession();
  if (reuse && current.email) {
    await reauthenticateWithCredential(current, EmailAuthProvider.credential(current.email, 'local-agent-demo'));
  }
  if (!role) return;
  const user = reuse ? current :
    (await signInWithEmailAndPassword(rawAuth, 'agent-' + role + '@example.test', 'local-agent-demo')).user;
  localStorage.setItem(getMenuModeStorageKey('cy_current_position', user.uid), role === 'reviewer' ? 'dev' : role);
  localStorage.setItem(getMenuModeStorageKey('cy_position_manual', user.uid), 'true');
  url.searchParams.delete('agentDemo');
  window.history.replaceState(window.history.state, '', url);
}
