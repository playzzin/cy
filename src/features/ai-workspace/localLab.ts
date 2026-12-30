import { signInWithEmailAndPassword } from 'firebase/auth';
import { getMenuModeStorageKey } from '../../utils/menuModeStorage';
import { rawAuth } from '../../config/firebaseAuth';
import { disableDevAdminSession } from '../../utils/devAdminSession';

export async function startLabSession() {
  const url = new URL(window.location.href);
  const role = url.searchParams.get('agentDemo');
  if (!role || !['dev', 'manager', 'leader'].includes(role)) return;
  if (rawAuth.emulatorConfig?.host !== '127.0.0.1' || rawAuth.emulatorConfig.port !== 9099 ||
      rawAuth.app.options.apiKey !== 'localAgentTestKey' || rawAuth.app.options.projectId !== 'cy-erp-staging-9c1e4') {
    throw new Error('가상 계정은 로컬 검증 서버 전용입니다.');
  }
  disableDevAdminSession();
  const { user } = await signInWithEmailAndPassword(rawAuth, 'agent-' + role + '@example.test', 'local-agent-demo');
  localStorage.setItem(getMenuModeStorageKey('cy_current_position', user.uid), role);
  localStorage.setItem(getMenuModeStorageKey('cy_position_manual', user.uid), 'true');
  url.searchParams.delete('agentDemo');
  window.history.replaceState(window.history.state, '', url);
}
