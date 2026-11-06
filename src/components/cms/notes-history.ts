/** Browser history entries for the notes workspace. URLs stay `/app?workspace=…&path=…`. */
export type NotesMode = 'visual' | 'markdown';

export type NotesEntry = {
  workspaceId: string;
  path: string;
  /** A full-page view other than a note, e.g. the Library or a chat. */
  view?: string;
  /** The open chat when view is `chat`. */
  chat?: string;
};

export type NotesHistoryState = NotesEntry & {
  notes: 1;
  mode?: NotesMode;
  scrollY?: number;
};

export function notesUrl({ workspaceId, path, view, chat }: NotesEntry) {
  const params = new URLSearchParams({ workspace: workspaceId });
  if (path) params.set('path', path);
  else if (view) {
    params.set('view', view);
    if (view === 'chat' && chat) params.set('chat', chat);
  }
  return `/app?${params.toString().replaceAll('+', '%20')}`;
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
  const view = path ? '' : (params.get('view') ?? '');
  const chat = view === 'chat' ? (params.get('chat') ?? '') : '';
  const workspaceId =
    params.get('workspace') ||
    (saved.path === path ? saved.workspaceId : undefined) ||
    fallbackWorkspace;
  const sameEntry = saved.path === path && saved.workspaceId === workspaceId;
  return notesState(
    { workspaceId, path, ...(view ? { view } : {}), ...(chat ? { chat } : {}) },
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
    (a.view ?? '') === (b.view ?? '') &&
    (a.chat ?? '') === (b.chat ?? '')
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
