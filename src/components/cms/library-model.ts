/** Library: a full-page view over every page, like Notion's Library. */
export type LibraryTab =
  | 'all'
  | 'recents'
  | 'favorites'
  | 'private'
  | 'published'
  | 'chats';

export type LibrarySort = 'manual' | 'title' | 'edited' | 'visited';

export type LibraryPage = {
  id: string;
  title: string;
  path: string;
  workspaceId: string;
  parentId?: string;
  favorite?: boolean;
  icon?: string;
  deletedAt?: string;
  published?: boolean;
  modifiedAt: string;
  tags?: unknown;
};

export type LibraryQuery = {
  tab: LibraryTab;
  search: string;
  /** Workspace id, or '' for every workspace. */
  workspace: string;
  tag: string;
  sort: LibrarySort;
};

export const LIBRARY_COLUMNS = [
  'workspace',
  'location',
  'edited',
  'visited',
  'tags',
  'status',
] as const;
export type LibraryColumn = (typeof LIBRARY_COLUMNS)[number];

const normalize = (value: string) => value.normalize('NFKC').toLowerCase();
export const tagList = (tags: unknown): string[] =>
  Array.isArray(tags)
    ? tags.filter((tag): tag is string => typeof tag === 'string')
    : typeof tags === 'string' && tags
      ? [tags]
      : [];

export function libraryRows<T extends LibraryPage>(
  pages: T[],
  visited: Record<string, string>,
  query: LibraryQuery
): T[] {
  const terms = normalize(query.search).split(/\s+/).filter(Boolean);
  const rows = pages.filter((page) => {
    if (page.deletedAt) return false;
    if (query.workspace && page.workspaceId !== query.workspace) return false;
    if (query.tag && !tagList(page.tags).includes(query.tag)) return false;
    if (query.tab === 'recents' && !visited[page.id]) return false;
    if (query.tab === 'favorites' && !page.favorite) return false;
    if (query.tab === 'private' && page.published) return false;
    if (query.tab === 'published' && !page.published) return false;
    const title = normalize(page.title || '');
    return terms.every((term) => title.includes(term));
  });
  const sort =
    query.tab === 'recents' && query.sort === 'manual' ? 'visited' : query.sort;
  const by = {
    manual: () => 0,
    title: (a: T, b: T) => a.title.localeCompare(b.title, 'zh-Hant'),
    edited: (a: T, b: T) => b.modifiedAt.localeCompare(a.modifiedAt),
    visited: (a: T, b: T) =>
      (visited[b.id] ?? '').localeCompare(visited[a.id] ?? ''),
  }[sort];
  return [...rows].sort(by);
}

/** Tags across pages, most used first, for the tag filter. */
export function libraryTags(pages: LibraryPage[]) {
  const counts = new Map<string, number>();
  for (const page of pages)
    if (!page.deletedAt)
      for (const tag of tagList(page.tags))
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([tag]) => tag);
}

/** Last visit per page id; kept on this device, newest wins. */
export function recordVisit(
  visited: Record<string, string>,
  pageId: string,
  at: string,
  limit = 500
) {
  const next = { ...visited, [pageId]: at };
  const entries = Object.entries(next).sort((a, b) => b[1].localeCompare(a[1]));
  return Object.fromEntries(entries.slice(0, limit));
}
