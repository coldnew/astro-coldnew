import { useEffect, useMemo, useRef, useState } from 'react';
import { getPostTime, listValues, type PostSummary } from './post-values';
import { useSearchRequest } from './use-search-request';

export type FilterMode = 'all' | 'favorites' | 'published' | 'drafts' | 'trash';
export type SortMode = 'manual' | 'updated' | 'date' | 'title';

/**
 * The pages the sidebar tree lists for a search, a filter and a sort order.
 * `textMatches` holds the ids whose page text contains the search, from the
 * server; the list itself carries no page text.
 */
export function filterPages(
  posts: PostSummary[],
  query: string,
  filter: FilterMode,
  sort: SortMode,
  textMatches?: ReadonlySet<string>,
  publicDates: Readonly<Record<string, string | undefined>> = {}
) {
  // 日期 matches the public blog: a published post by the date it shows there.
  const dated = (post: PostSummary) => {
    const value = publicDates[post.id];
    return value ? new Date(value).getTime() : getPostTime(post, 'date');
  };
  const search = query.trim().toLowerCase();
  return posts
    .filter((post) => {
      if (filter === 'trash' ? !post.deletedAt : post.deletedAt) return false;
      if (filter === 'favorites' && !post.favorite) return false;
      if (filter === 'published' && !post.published) return false;
      if (filter === 'drafts' && post.published) return false;
      if (!search) return true;
      if (textMatches?.has(post.id)) return true;
      return [
        post.title,
        post.path,
        post.description,
        ...listValues(post.tags),
        ...listValues(post.category),
      ]
        .join(' ')
        .toLowerCase()
        .includes(search);
    })
    .sort((a, b) => {
      if (sort === 'manual') return 0;
      if (sort === 'title') return a.title.localeCompare(b.title);
      if (sort === 'date') return dated(b) - dated(a);
      return getPostTime(b, 'updated') - getPostTime(a, 'updated');
    });
}

/**
 * The sidebar's search box, filter tabs and sort order over `posts`, the
 * pages of `workspaceId`.
 */
export function usePageTreeFilter(
  posts: PostSummary[],
  workspaceId = '',
  publicDates?: Readonly<Record<string, string | undefined>>
) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');
  const [sort, setSort] = useState<SortMode>('date');
  const search = query.trim();
  const found = useSearchRequest<{ ids: string[] }>(
    search
      ? `/api/workspace/search?${new URLSearchParams({
          mode: 'contains',
          q: search,
          ...(workspaceId ? { workspace: workspaceId } : {}),
        })}`
      : undefined
  );
  const textMatches = useMemo(
    () => (found ? new Set(found.ids) : undefined),
    [found]
  );
  const filteredPosts = useMemo(
    () => filterPages(posts, query, filter, sort, textMatches, publicDates),
    [filter, posts, query, sort, textMatches, publicDates]
  );
  return { query, setQuery, filter, setFilter, sort, setSort, filteredPosts };
}

/**
 * The sidebar as a drawer on narrow screens: closes when the screen widens,
 * and while open locks page scroll, traps Tab, closes on Escape and returns
 * focus to its toggle.
 */
export function useSidebarDrawer() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const sidebarRef = useRef<HTMLElement>(null);
  const sidebarToggleRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const mobile = window.matchMedia('(max-width: 1023px)');
    const onResize = () => {
      if (!mobile.matches) setSidebarOpen(false);
    };
    mobile.addEventListener('change', onResize);
    if (!sidebarOpen)
      return () => mobile.removeEventListener('change', onResize);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const focusable = () =>
      Array.from(
        sidebarRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), select:not(:disabled), summary, a[href]'
        ) ?? []
      ).filter((element) => element.getClientRects().length > 0);
    focusable()[0]?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setSidebarOpen(false);
      }
      if (event.key !== 'Tab') return;
      const elements = focusable();
      const next = event.shiftKey ? elements[elements.length - 1] : elements[0];
      if (
        (event.shiftKey && document.activeElement === elements[0]) ||
        (!event.shiftKey &&
          document.activeElement === elements[elements.length - 1])
      ) {
        event.preventDefault();
        next?.focus();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      mobile.removeEventListener('change', onResize);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      sidebarToggleRef.current?.focus();
    };
  }, [sidebarOpen]);
  return { sidebarOpen, setSidebarOpen, sidebarRef, sidebarToggleRef };
}
