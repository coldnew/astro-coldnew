import { useEffect, useRef } from 'react';
import { subscribeWorkspaceEvents } from './workspace-events';

/**
 * Runs `reconcile` whenever the page may have missed changes: a reconnected
 * event stream (it starts fresh, without replaying missed events), coming
 * back online, or returning to the tab or window.
 */
export function useReconcileOnReturn(reconcile: () => void) {
  const latest = useRef(reconcile);
  latest.current = reconcile;
  useEffect(() => {
    const run = () => latest.current();
    const visible = () => {
      if (document.visibilityState === 'visible') run();
    };
    const unsubscribe = subscribeWorkspaceEvents('hello', run);
    document.addEventListener('visibilitychange', visible);
    window.addEventListener('online', run);
    window.addEventListener('pageshow', run);
    window.addEventListener('focus', run);
    return () => {
      unsubscribe();
      document.removeEventListener('visibilitychange', visible);
      window.removeEventListener('online', run);
      window.removeEventListener('pageshow', run);
      window.removeEventListener('focus', run);
    };
  }, []);
}

/** Runs `flush` when the tab is left or hidden (the last chance to keep a draft). */
export function useFlushOnHide(flush: () => void) {
  const latest = useRef(flush);
  latest.current = flush;
  useEffect(() => {
    const run = () => latest.current();
    const hidden = () => {
      if (document.visibilityState === 'hidden') run();
    };
    window.addEventListener('pagehide', run);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.removeEventListener('pagehide', run);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, []);
}
