import { useEffect, useRef } from 'react';

/** Retry only a caller-approved immutable save receipt, while the page can run.
 * Wi-Fi/VPN recovery does not always emit online, so use a capped backoff too. */
export function useSaveReconnect(
  enabled: boolean,
  busy: boolean,
  onRetry: () => void
) {
  const retry = useRef(onRetry);
  retry.current = onRetry;
  const attempts = useRef(0);
  useEffect(() => {
    if (!enabled) attempts.current = 0;
  }, [enabled]);
  useEffect(() => {
    if (!enabled || busy) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let fired = false;
    const available = () =>
      navigator.onLine && document.visibilityState === 'visible';
    const clear = () => clearTimeout(timer);
    const run = () => {
      clear();
      if (fired || !available()) return;
      fired = true;
      attempts.current++;
      retry.current();
    };
    const visibility = () => {
      if (available()) run();
      else clear();
    };
    if (available())
      timer = setTimeout(
        run,
        [3000, 10000, 30000][Math.min(attempts.current, 2)]
      );
    window.addEventListener('online', run);
    window.addEventListener('focus', run);
    window.addEventListener('pageshow', run);
    window.addEventListener('pagehide', clear);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      clear();
      window.removeEventListener('online', run);
      window.removeEventListener('focus', run);
      window.removeEventListener('pageshow', run);
      window.removeEventListener('pagehide', clear);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [enabled, busy]);
}
