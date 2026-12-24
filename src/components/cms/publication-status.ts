import { useCallback, useEffect, useState } from 'react';

/** Where a page stands on the public blog. */
export type PublicationState =
  | 'live'
  | 'deploying'
  | 'pending'
  | 'failed'
  | 'unknown'
  | 'published'
  | 'unpublished'
  | 'private';

export type PagePublication = {
  state: PublicationState;
  url: string;
  publishedAt: string;
  /** The date the public site shows for the post. */
  date?: string;
};

export const PUBLICATION_LABELS: Record<PublicationState, string> = {
  live: '已上線',
  deploying: '上線中',
  pending: '有更新尚未上線',
  failed: '上線失敗',
  unknown: '線上狀態待確認',
  published: '已發布',
  unpublished: '未發布',
  private: '私人筆記',
};

/** States that mean the page is (or is about to be) public. */
export const PUBLIC_STATES: ReadonlySet<PublicationState> = new Set([
  'live',
  'deploying',
  'pending',
  'failed',
  'unknown',
  'published',
]);

/**
 * The state shown for a page: its publication when it has one, otherwise
 * not published (Blog workspace) or private (workspaces that never publish).
 */
export function pagePublicationState(
  pageId: string | undefined,
  pages: Record<string, PagePublication>,
  publishingEnabled: boolean
): PublicationState {
  const entry = pageId ? pages[pageId] : undefined;
  if (entry) return entry.state;
  return publishingEnabled ? 'unpublished' : 'private';
}

const POLL_MS = 30_000;
const BUSY_POLL_MS = 5_000;

/** Every published page's state, refreshed on a timer and on demand. */
export function usePublicationStates() {
  const [pages, setPages] = useState<Record<string, PagePublication>>({});
  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/workspace/publication-states');
      if (!response.ok) return;
      const result = (await response.json()) as {
        pages?: Record<string, PagePublication>;
      };
      setPages(result.pages ?? {});
    } catch {
      /* Offline or server restarting: keep the last known states. */
    }
  }, []);
  const busy = Object.values(pages).some(
    (page) => page.state === 'deploying' || page.state === 'pending'
  );
  useEffect(() => {
    void refresh();
    const timer = setInterval(
      () => {
        if (document.visibilityState === 'visible') void refresh();
      },
      busy ? BUSY_POLL_MS : POLL_MS
    );
    return () => clearInterval(timer);
  }, [refresh, busy]);
  return { pages, refresh };
}

/**
 * Publication status of the open page: every page's state, the open one's,
 * and whether its saved note differs from its public snapshot.
 */
export function useSelectedPublication({
  pageId,
  path,
  revision,
  enabled,
}: {
  pageId?: string;
  path: string;
  revision?: string;
  enabled: boolean;
}) {
  const { pages, refresh } = usePublicationStates();
  const selected = pageId ? pages[pageId] : undefined;
  const state = pagePublicationState(pageId, pages, enabled);
  const [changed, setChanged] = useState(false);
  const snapshot = selected?.publishedAt;
  useEffect(() => {
    setChanged(false);
    if (!path || !snapshot) return;
    const abort = new AbortController();
    fetch(
      // The revision re-checks after every save.
      `/api/workspace/publication?path=${encodeURIComponent(path)}&revision=${encodeURIComponent(revision ?? '')}`,
      { signal: abort.signal }
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((result) => {
        if (result) setChanged(result.changed === true);
      })
      .catch(() => {});
    return () => abort.abort();
  }, [path, snapshot, revision]);
  return { pages, refresh, selected, state, changed };
}
