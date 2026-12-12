import { useEffect, useState } from 'react';

/**
 * Page text is searched on the server, so the page list can leave it out.
 * Fetches `url` after a short pause in typing and returns its JSON only while
 * `url` is still the one asked for; until then (or offline, or on an error)
 * it returns `undefined` and callers show what they can match locally.
 */
export function useSearchRequest<T>(url: string | undefined, delay = 150) {
  const [answer, setAnswer] = useState<{ url: string; data: T }>();
  useEffect(() => {
    if (!url) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetch(url, { signal: controller.signal, cache: 'no-store' })
        .then((response) => (response.ok ? response.json() : undefined))
        .then((data: T | undefined) => {
          if (data !== undefined) setAnswer({ url, data });
        })
        .catch(() => {});
    }, delay);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [url, delay]);
  return answer && answer.url === url ? answer.data : undefined;
}
