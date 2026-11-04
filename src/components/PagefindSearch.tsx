'use client';

import { Search, X } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface PagefindResult {
  url: string;
  meta: {
    title: string;
  };
  excerpt: string;
  sub_results: Array<{
    title: string;
    url: string;
    excerpt: string;
  }>;
}

interface PagefindSearchResult {
  results: Array<{
    data: () => Promise<PagefindResult>;
  }>;
}

interface PagefindModule {
  init: () => Promise<void>;
  search: (query: string) => Promise<PagefindSearchResult>;
}

interface PagefindSearchDialogProps {
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  links?: Array<[string, string]>;
}

export function PagefindSearchDialog({
  open = false,
  onOpenChange = () => {},
  links = [],
}: PagefindSearchDialogProps) {
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<
    Array<{ type: 'page' | 'text'; id: string; content: string; url: string }>
  >([]);
  const [isLoading, setIsLoading] = useState(false);
  const pagefindRef = useRef<PagefindModule | null>(null);
  const pagefindLoadedRef = useRef(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const defaultItems = useMemo(
    () =>
      links.map(([name, link]) => ({
        type: 'page' as const,
        id: name,
        content: name,
        url: link,
      })),
    [links]
  );

  const runSearch = useCallback(
    async (query: string) => {
      const pf = pagefindRef.current;
      if (!pf) {
        return;
      }

      if (!query.trim()) {
        setResults(defaultItems);
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const searchResult = await pf.search(query);
        const items = await Promise.all(
          searchResult.results.slice(0, 10).flatMap(async (result) => {
            const data = await result.data();
            const pageItem = {
              type: 'page' as const,
              id: data.url,
              content: data.meta.title,
              url: data.url,
            };
            const subItems = (data.sub_results ?? [])
              .slice(0, 3)
              .map((sub, idx) => ({
                type: 'text' as const,
                id: `${data.url}#${idx}`,
                content: `${data.meta.title}: ${sub.excerpt.replace(/<[^>]*>/g, '')}`,
                url: sub.url || data.url,
              }));
            return [pageItem, ...subItems];
          })
        );
        setResults(items.flat());
      } catch (err) {
        console.error('Search error:', err);
        setResults([]);
      } finally {
        setIsLoading(false);
      }
    },
    [defaultItems]
  );

  useEffect(() => {
    if (!open) {
      return;
    }

    inputRef.current?.focus();

    if (pagefindLoadedRef.current) {
      return;
    }

    const loadPagefind = async () => {
      try {
        const pagefindModule = (await import(
          /* @vite-ignore */
          '/pagefind/pagefind.js?url'.replace('?url', '').replace('?', '')
        )) as unknown as PagefindModule;
        await pagefindModule.init();
        pagefindRef.current = pagefindModule;
        pagefindLoadedRef.current = true;
        await runSearch(inputRef.current?.value ?? '');
      } catch (err) {
        console.error('Failed to load pagefind:', err);
      }
    };

    loadPagefind();
  }, [open, runSearch]);

  useEffect(() => {
    if (!open) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onOpenChange]);

  const handleSearchChange = useCallback(
    (value: string) => {
      setSearch(value);
      runSearch(value);
    },
    [runSearch]
  );

  const visibleItems = search.trim() ? results : defaultItems;

  if (!open) {
    return null;
  }

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true">
      <button
        type="button"
        className="absolute inset-0 bg-fd-overlay"
        aria-label="Close search"
        onClick={() => onOpenChange(false)}
      />
      <div className="absolute left-1/2 top-16 w-[min(calc(100vw-2rem),42rem)] -translate-x-1/2 overflow-hidden rounded-lg border border-fd-border bg-fd-popover text-fd-popover-foreground shadow-xl">
        <div className="flex items-center gap-3 border-b border-fd-border px-4 py-3">
          <Search className="size-4 text-fd-muted-foreground" aria-hidden />
          <input
            ref={inputRef}
            value={search}
            onChange={(event) => handleSearchChange(event.currentTarget.value)}
            placeholder="搜尋文章…"
            className="min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-fd-muted-foreground"
          />
          <button
            type="button"
            className="rounded-md p-1.5 text-fd-muted-foreground transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
            aria-label="Close search"
            onClick={() => onOpenChange(false)}
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        <div className="max-h-[28rem] overflow-y-auto p-2">
          {isLoading ? (
            <p className="px-3 py-8 text-center text-sm text-fd-muted-foreground">
              搜尋中…
            </p>
          ) : visibleItems.length > 0 ? (
            visibleItems.map((item) => (
              <a
                key={item.id}
                href={item.url}
                className="block rounded-md px-3 py-2 text-sm transition-colors hover:bg-fd-accent hover:text-fd-accent-foreground"
                onClick={() => onOpenChange(false)}
              >
                <span className="block truncate font-medium">
                  {item.content}
                </span>
                <span className="block truncate text-xs text-fd-muted-foreground">
                  {item.url}
                </span>
              </a>
            ))
          ) : (
            <p className="px-3 py-8 text-center text-sm text-fd-muted-foreground">
              沒有找到符合的文章。
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
