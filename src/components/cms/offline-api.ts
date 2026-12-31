import {
  monthDays,
  rangeEntries,
  sameDayEntries,
  searchEntries,
  tagCounts,
  writtenEntries,
} from '../../lib/diary-queries';
import type { PostDetail } from './frontmatter-form';
import { listOfflinePages, type OfflinePage } from './offline-store';
import type { PostSummary } from './post-values';

/**
 * Local-first reads: when the notes server cannot be reached (Mac asleep,
 * ZeroTier still waking on cellular), the app's page list and page loads are
 * answered from the on-device mirror so the editor opens like a native app.
 * Writes are never answered here; they fail and stay as local drafts.
 */

const WORKSPACES_KEY = 'notes-offline-workspaces';
/** How long a read waits for the server before the mirror answers. */
export const OFFLINE_READ_TIMEOUT = 5000;

let offline = false;
const listeners = new Set<(offline: boolean) => void>();
export const isServingOffline = () => offline;
export function onOfflineChange(listener: (offline: boolean) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function setServingOffline(value: boolean) {
  if (offline === value) return;
  offline = value;
  for (const listener of listeners) listener(value);
  if (value) watchForServer();
}

/** iOS does not fire `online` when ZeroTier wakes, so poll while offline. */
function watchForServer() {
  const check = async () => {
    if (!offline) return;
    if (document.visibilityState === 'visible')
      try {
        const response = await fetch('/api/workspace/workspaces', {
          cache: 'no-store',
          signal: AbortSignal.timeout(8000),
        });
        if (response.ok) {
          setServingOffline(false);
          // Save retries, page reconcile and the mirror already listen for this.
          window.dispatchEvent(new Event('online'));
          return;
        }
      } catch {
        /* Still unreachable. */
      }
    setTimeout(check, 4000);
  };
  setTimeout(check, 4000);
}

export function rememberWorkspaces(url: string, payload: unknown) {
  if (url === '/api/workspace/workspaces')
    try {
      localStorage.setItem(WORKSPACES_KEY, JSON.stringify(payload));
    } catch {
      /* Storage full or disabled: offline falls back to one workspace. */
    }
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function offlineSummary(page: OfflinePage): PostSummary {
  const data = page.frontmatter;
  return {
    workspaceId: page.workspaceId,
    path: page.path,
    id: page.id,
    title: page.title,
    description: text(data.description),
    date: text(data.date) || null,
    updatedDate: text(data.updatedDate) || null,
    published: data.published === true,
    tags: (data.tags as string[] | string | undefined) ?? [],
    category: (data.category as string[] | string | undefined) ?? '',
    parentId: text(data.parentId),
    order: typeof data.order === 'number' ? data.order : 0,
    position: text(data.position) || undefined,
    favorite: data.favorite === true,
    template: data.template === true,
    frontmatter: data,
    icon: text(data.icon),
    cover: text(data.cover),
    createdAt: text(data.createdAt) || undefined,
    deletedAt: '',
    revision: page.revision,
    modifiedAt: text(data.updatedAt) || page.savedAt,
    previewUrl: '',
    // Offline there is no server search: quick search matches page text here.
    markdown: page.markdown,
  };
}

/** The mirror's answer for a read the app makes, or undefined if it has none. */
export function offlineAnswer(url: string, pages: OfflinePage[]) {
  const parsed = new URL(url, 'http://local');
  const params = parsed.searchParams;
  const live = pages.filter((page) => page.format === 1);
  if (parsed.pathname === '/api/workspace/workspaces') {
    const saved = localStorage.getItem(WORKSPACES_KEY);
    return saved
      ? JSON.parse(saved)
      : {
          workspaces: [{ id: 'personal', name: '個人筆記', publication: null }],
        };
  }
  if (parsed.pathname === '/api/workspace/pages') {
    const id = params.get('id');
    return {
      posts: live
        .filter((page) => !id || page.id === id)
        .map((page) => offlineSummary(page)),
    };
  }
  if (parsed.pathname === '/api/workspace/page') {
    const id = params.get('id');
    const path = params.get('path');
    const page = live.find((item) =>
      id ? item.id === id : item.path === path
    );
    if (!page) return undefined;
    const post: PostDetail = {
      workspaceId: page.workspaceId,
      path: page.path,
      id: page.id,
      revision: page.revision,
      frontmatter: page.frontmatter,
      markdown: page.markdown,
      previewUrl: '',
    };
    return { post };
  }
  const daily = /^\/api\/workspace\/daily\/([a-z-]+)$/.exec(parsed.pathname);
  if (daily) {
    const workspace = params.get('workspace') ?? '';
    const written = () => writtenEntries(live, workspace);
    switch (daily[1]) {
      case 'range':
        return {
          entries: rangeEntries(
            written(),
            params.get('from') ?? '',
            params.get('to') ?? ''
          ),
        };
      case 'same-day':
        return { entries: sameDayEntries(written(), params.get('date') ?? '') };
      case 'search':
        return { entries: searchEntries(written(), params.get('q')) };
      case 'tags':
        return { tags: tagCounts(written()) };
      case 'month':
        return { days: monthDays(live, workspace, params.get('month') ?? '') };
    }
  }
  return undefined;
}

const READS =
  /^\/api\/workspace\/(?:pages|page|workspaces|daily\/(?:range|same-day|search|tags|month))(?:\?|$)/;
export const answersOffline = (url: string, init?: RequestInit) =>
  (init?.method ?? 'GET').toUpperCase() === 'GET' && READS.test(url);

export async function readOffline(url: string) {
  const answer = offlineAnswer(url, await listOfflinePages());
  if (answer === undefined) throw new Error('離線：此頁面沒有下載到這台裝置。');
  return answer;
}
