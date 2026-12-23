import { useCallback, useState } from 'react';
import { recordVisit } from './library-model';
import { parseOpened, rememberOpened } from './notes-history';

const OPENED_KEY = 'notes-recently-opened';
const VISITED_KEY = 'notes-last-visited';

/** Saved state is a convenience: unreadable or full storage just starts empty. */
function read<T>(load: () => T, fallback: T): T {
  try {
    return load();
  } catch {
    return fallback;
  }
}

/** The most recently opened page id in a workspace, read fresh from storage. */
export const lastOpenedId = (workspaceId: string): string | undefined =>
  read(
    () => parseOpened(localStorage.getItem(OPENED_KEY))[workspaceId]?.[0],
    undefined
  );

/**
 * Recently opened pages per workspace and each page's last visit, kept in
 * localStorage (moved out of CmsApp, MNT04).
 */
export function useRecentPages() {
  const [openedIds, setOpenedIds] = useState<Record<string, string[]>>(() =>
    read(() => parseOpened(localStorage.getItem(OPENED_KEY)), {})
  );
  const [visited, setVisited] = useState<Record<string, string>>(() =>
    read(() => JSON.parse(localStorage.getItem(VISITED_KEY) ?? '{}'), {})
  );
  const remember = useCallback((workspaceId: string, id: string) => {
    try {
      const opened = rememberOpened(
        parseOpened(localStorage.getItem(OPENED_KEY)),
        workspaceId,
        id
      );
      localStorage.setItem(OPENED_KEY, JSON.stringify(opened));
      setVisited((current) => {
        const next = recordVisit(current, id, new Date().toISOString());
        localStorage.setItem(VISITED_KEY, JSON.stringify(next));
        return next;
      });
      setOpenedIds(opened);
    } catch {
      /* Recent pages are a convenience only. */
    }
  }, []);
  return { openedIds, visited, remember };
}
