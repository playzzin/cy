import { useContext, useEffect, useRef } from 'react';
import { parsePath, UNSAFE_LocationContext, UNSAFE_NavigationContext } from 'react-router-dom';

const popGuards = new Set<(event: PopStateEvent) => void>();

function guardBrowserHistory(event: PopStateEvent) {
  for (const guard of Array.from(popGuards)) {
    guard(event);
    if (event.cancelBubble) break;
  }
}

// Chrome can deliver window popstate in registration order even for a capture
// listener. Register before BrowserRouter so a blocked trip never reaches it.
export function installUnsavedRequestHistory() {
  window.addEventListener('popstate', guardBrowserHistory, true);
  return () => window.removeEventListener('popstate', guardBrowserHistory, true);
}

/** BrowserRouter navigation (including programmatic menu navigation). */
export function useUnsavedRequestGuard(
  dirty: boolean,
  message: string | (() => Promise<boolean>) = '저장하지 않은 입력이 있습니다. 이 화면을 나갈까요?'
) {
  const context = useContext(UNSAFE_NavigationContext);
  const route = useContext(UNSAFE_LocationContext);
  const latest = useRef({ dirty, message, route });
  latest.current = { dirty, message, route };
  useEffect(() => {
    if (!context?.navigator) return;
    const navigator = context.navigator;
    const push = navigator.push, replace = navigator.replace;
    let index = window.history.state?.idx as number | undefined;
    let restoring: { index: number; afterRestore?: () => void } | null = null;
    let permittedIndex: number | null = null;
    const currentPath = () => latest.current.route?.location.pathname ?? window.location.pathname;
    let disposed = false;
    let confirming = false;
    const requestLeave = (proceed: () => void) => {
      if (confirming || restoring) return;
      const { dirty, message } = latest.current;
      if (!dirty) return proceed();
      if (typeof message === 'string') {
        if (window.confirm(message)) proceed();
        return;
      }
      // The save dialog may stay open across multiple clicks or Back events.
      confirming = true;
      void message().then(allowed => {
        if (!allowed || disposed) return;
        // A second Back can still be returning to the draft when saving finishes.
        if (restoring) restoring.afterRestore = proceed;
        else proceed();
      }).catch(error => console.error('이동 전 저장 확인 실패', error))
        .finally(() => { confirming = false; });
    };
    const leavesPage = (to: Parameters<typeof push>[0]) =>
      ((typeof to === 'string' ? parsePath(to).pathname : to.pathname) || currentPath()) !== currentPath();
    const guardedPush: typeof push = (...args) => {
      const proceed = () => { push.apply(navigator, args); index = window.history.state?.idx; };
      if (leavesPage(args[0])) requestLeave(proceed);
      else if (!restoring && !confirming) proceed();
    };
    const guardedReplace: typeof replace = (...args) => {
      const proceed = () => { replace.apply(navigator, args); index = window.history.state?.idx; };
      if (leavesPage(args[0])) requestLeave(proceed);
      else if (!restoring && !confirming) proceed();
    };
    // Restore the current entry without unmounting the draft, then ask once.
    const onPop = (event: PopStateEvent) => {
      const nextIndex = event.state?.idx as number | undefined;
      if (restoring) {
        event.stopImmediatePropagation();
        if (nextIndex !== restoring.index) {
          if (typeof nextIndex === 'number') window.history.go(restoring.index - nextIndex);
          return;
        }
        const { afterRestore } = restoring;
        restoring = null;
        afterRestore?.();
        return;
      }
      if (nextIndex === permittedIndex) { permittedIndex = null; index = nextIndex; return; }
      // Menu open/close and hash changes keep this form mounted.
      if ((!latest.current.dirty && !confirming) || window.location.pathname === currentPath() ||
          typeof index !== 'number' || typeof nextIndex !== 'number' || index === nextIndex) {
        index = nextIndex; return;
      }
      event.stopImmediatePropagation();
      const delta = nextIndex - index;
      restoring = { index };
      if (!confirming) {
        restoring.afterRestore = () => requestLeave(() => {
          permittedIndex = nextIndex;
          window.history.go(delta);
        });
      }
      window.history.go(-delta);
    };
    navigator.push = guardedPush; navigator.replace = guardedReplace;
    popGuards.add(onPop);
    return () => {
      disposed = true;
      if (navigator.push === guardedPush) navigator.push = push;
      if (navigator.replace === guardedReplace) navigator.replace = replace;
      popGuards.delete(onPop);
    };
  }, [context?.navigator]);
}
