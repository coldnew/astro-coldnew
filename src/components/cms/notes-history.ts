import type { Mode } from './editor-catalog';
/** Browser history entries: 筆記 at `/notes?workspace=…&path=…`, 帳本 at `/finance?…`. */
export type NotesMode = 'visual' | 'markdown';

export type NotesEntry = {
  workspaceId: string;
  path: string;
  /** Local recovery record; never interpreted as a writable source path. */
  draft?: string;
  /** A full-page view other than a note, e.g. the Library or a chat. */
  view?: string;
  /** The open chat when view is `chat`. */
  chat?: string;
  /** The open tab when view is `finance`. */
  tab?: string;
};

export type NotesHistoryState = NotesEntry & {
  notes: 1;
  mode?: NotesMode;
  scrollY?: number;
};

/** Launched as 帳本 (/finance, its own home-screen app) rather than 筆記 (/notes). */
export const FINANCE_APP =
  typeof location !== 'undefined' &&
  location.pathname.replace(/\/$/, '') === '/finance';

/** Launched as 日記 (/diary, or /journal): the same app opened on today's entry. */
export const DIARY_APP =
  typeof location !== 'undefined' &&
  ['/diary', '/journal'].includes(location.pathname.replace(/\/$/, ''));

/** A bare /app (or /): the launcher listing every app. /app?… stays 筆記 for old links. */
export const LAUNCHER =
  typeof location !== 'undefined' &&
  ['/app', ''].includes(location.pathname.replace(/\/$/, '')) &&
  !location.search;

/** The workspace the opening URL named: kept even when it belongs to the other app. */
export const LINKED_WORKSPACE =
  typeof location !== 'undefined'
    ? new URLSearchParams(location.search).get('workspace')
    : null;

/** A search the opening URL brought (?q=, from ⌘K in another app), read before any rewrite. */
export const LINKED_QUERY =
  typeof location !== 'undefined'
    ? new URLSearchParams(location.search).get('q')
    : null;

/** Apps are views of the same workspaces: 帳本 and 日記 list those with their feature on; 筆記 all but 日記's. */
export const ownWorkspace = (workspace: { features?: unknown[] }) =>
  FINANCE_APP
    ? (workspace.features?.includes('finance') ?? false)
    : DIARY_APP
      ? (workspace.features?.includes('diary') ?? false)
      : !workspace.features?.includes('diary');

export function notesUrl({
  workspaceId,
  path,
  draft,
  view,
  chat,
  tab,
}: NotesEntry) {
  const params = new URLSearchParams({ workspace: workspaceId });
  if (path) params.set('path', path);
  else if (view) {
    params.set('view', view);
    if (view === 'chat' && chat) params.set('chat', chat);
    if (view === 'finance' && tab) params.set('tab', tab);
  }
  if (draft) params.set('draft', draft);
  // 日記 keeps every address under /diary: its home-screen app is scoped there.
  const base = DIARY_APP
    ? '/diary'
    : FINANCE_APP && !path && view === 'finance'
      ? '/finance'
      : '/notes';
  return `${base}?${params.toString().replaceAll('+', '%20')}`;
}

export function notesState(
  entry: NotesEntry,
  view: { mode?: NotesMode; scrollY?: number } = {}
): NotesHistoryState {
  const state: NotesHistoryState = { notes: 1, ...entry };
  if (view.mode) state.mode = view.mode;
  if (Number.isFinite(view.scrollY) && (view.scrollY ?? 0) > 0)
    state.scrollY = Math.round(view.scrollY ?? 0);
  return state;
}

/** Reads a popped entry; the URL wins so hand-edited or old bookmarks still work. */
export function readNotesEntry(
  search: string,
  state: unknown,
  fallbackWorkspace: string
): NotesHistoryState {
  const params = new URLSearchParams(search);
  const saved =
    state && typeof state === 'object' && (state as { notes?: unknown }).notes
      ? (state as Partial<NotesHistoryState>)
      : {};
  const path = params.get('path') ?? '';
  const draft = params.get('draft') || undefined;
  // /finance without ?view= is the finance home (CmsApp opens it the same way).
  const view = path
    ? ''
    : (params.get('view') ?? (FINANCE_APP ? 'finance' : ''));
  const chat = view === 'chat' ? (params.get('chat') ?? '') : '';
  const tab = view === 'finance' ? (params.get('tab') ?? '') : '';
  const workspaceId =
    params.get('workspace') ||
    (saved.path === path ? saved.workspaceId : undefined) ||
    fallbackWorkspace;
  const sameEntry =
    saved.path === path &&
    saved.workspaceId === workspaceId &&
    (saved.draft ?? '') === (draft ?? '');
  return notesState(
    {
      workspaceId,
      path,
      ...(draft ? { draft } : {}),
      ...(view ? { view } : {}),
      ...(chat ? { chat } : {}),
      ...(tab ? { tab } : {}),
    },
    sameEntry
      ? {
          mode:
            saved.mode === 'markdown' || saved.mode === 'visual'
              ? saved.mode
              : undefined,
          scrollY: typeof saved.scrollY === 'number' ? saved.scrollY : 0,
        }
      : {}
  );
}

export function sameNotesEntry(a: NotesEntry, b: NotesEntry) {
  return (
    a.workspaceId === b.workspaceId &&
    a.path === b.path &&
    (a.draft ?? '') === (b.draft ?? '') &&
    (a.view ?? '') === (b.view ?? '') &&
    (a.chat ?? '') === (b.chat ?? '') &&
    (a.tab ?? '') === (b.tab ?? '')
  );
}

const RECENT_LIMIT = 8;

/** Most recently opened page IDs per workspace, newest first. */
export function rememberOpened(
  current: Record<string, string[]>,
  workspaceId: string,
  pageId: string
) {
  const list = [
    pageId,
    ...(current[workspaceId] ?? []).filter((id) => id !== pageId),
  ];
  return { ...current, [workspaceId]: list.slice(0, RECENT_LIMIT) };
}

export function parseOpened(value: string | null): Record<string, string[]> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return {};
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([workspace, ids]) =>
        Array.isArray(ids)
          ? [
              [
                workspace,
                ids
                  .filter((id): id is string => typeof id === 'string')
                  .slice(0, RECENT_LIMIT),
              ],
            ]
          : []
      )
    );
  } catch {
    return {};
  }
}

/** How the notes app opens a page. */
export type SelectOptions = {
  /** Automatic refresh must follow a stable identity, never a filename. */
  expectedId?: string;
  refresh?: boolean;
  offerDraft?: boolean;
  /** push: new navigation, replace: same entry, none: already moved by popstate. */
  history?: 'push' | 'replace' | 'none';
  /** Scroll to and flash the first occurrence of this text after loading. */
  reveal?: string;
  /** `reveal` is a heading's text: match only that heading. */
  revealHeading?: boolean;
  confirmed?: boolean;
  mode?: Mode;
  scrollY?: number;
};
