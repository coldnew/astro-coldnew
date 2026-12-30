import { useEffect, useState } from 'react';

/**
 * The days of `month` (YYYY-MM) that have a daily note in the workspace,
 * read again when `pages` changes; empty while loading or on failure.
 */
export function useDailyMonth(
  workspace: string,
  month: string,
  pages: unknown
) {
  const [days, setDays] = useState<Set<string>>(new Set());
  useEffect(() => {
    void pages;
    const controller = new AbortController();
    fetch(
      `/api/workspace/daily/month?workspace=${encodeURIComponent(workspace)}&month=${month}`,
      { signal: controller.signal, cache: 'no-store' }
    )
      .then((response) => (response.ok ? response.json() : { days: [] }))
      .then((data: { days: { day: string }[] }) =>
        setDays(new Set(data.days.map((item) => item.day)))
      )
      .catch(() => {});
    return () => controller.abort();
  }, [workspace, month, pages]);
  return days;
}
