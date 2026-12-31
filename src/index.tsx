// Build timestamp: 2026-01-20T16:50:00+09:00 - Force rebuild for menu sync fix
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import './index.css';
import AppErrorBoundary from './app/bootstrap/AppErrorBoundary';
import { setupChunkLoadRecovery } from './app/bootstrap/runtimeRecovery';
import { setupDeferredSentry } from './app/bootstrap/sentry';
import { setupPwaInstallPromptCapture } from './pwaInstallPrompt';
import { registerServiceWorker } from './serviceWorkerRegistration';
import { installBrowserDownloadAudit } from './services/fileTransferAuditService';
import { isDevPreviewFrame } from './utils/devPreviewRuntime';
import { installUnsavedRequestHistory } from './hooks/useUnsavedRequestGuard';

setupChunkLoadRecovery();
installUnsavedRequestHistory();
if (!isDevPreviewFrame) {
  setupPwaInstallPromptCapture();
  setupDeferredSentry();
  installBrowserDownloadAudit();
}

const root = ReactDOM.createRoot(
  document.getElementById('root') as HTMLElement
);

const render = () => root.render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>
);

// Explicit local emulator lab only. Never sign in to a remote Firebase project.
if (process.env.NODE_ENV === 'development' && process.env.REACT_APP_AGENT_LAB === 'true' &&
    process.env.REACT_APP_USE_EMULATORS === 'true' && !isDevPreviewFrame &&
    ['localhost', '127.0.0.1'].includes(window.location.hostname)) {
  void import('./features/ai-workspace/localLab').then(lab => lab.startLabSession()).then(render)
    .catch(() => { root.render(<p>가상 계정 연결에 실패했습니다. 로컬 인증 서버를 확인해 주세요.</p>); });
} else render();

if (!isDevPreviewFrame) registerServiceWorker();
