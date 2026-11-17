import { useEffect, useState } from 'react';

/** Whether the browser reports a network connection, kept current. */
export function useNetworkOnline() {
  const [networkOnline, setNetworkOnline] = useState(navigator.onLine);
  useEffect(() => {
    const changed = () => setNetworkOnline(navigator.onLine);
    window.addEventListener('online', changed);
    window.addEventListener('offline', changed);
    return () => {
      window.removeEventListener('online', changed);
      window.removeEventListener('offline', changed);
    };
  }, []);
  return networkOnline;
}
