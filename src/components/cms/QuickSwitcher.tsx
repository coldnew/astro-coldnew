import { FileText, Search, Star, X } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  breadcrumb,
  type SearchablePage,
  type SearchResult,
  searchPages,
  searchTerms,
} from './quick-search';

type Workspace = { id: string; name: string };
type Section = { label: string; results: SearchResult[] };

export function QuickSwitcher({
  pages,
  workspaces,
  workspaceId,
  recentIds,
  onOpen,
  onClose,
}: {
  pages: SearchablePage[];
  workspaces: Workspace[];
  workspaceId: string;
  /** Recently opened page IDs, newest first. */
  recentIds: string[];
  /** `term` is the first keyword, used to jump to the matching paragraph. */
  onOpen: (page: SearchablePage, term?: string) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [allWorkspaces, setAllWorkspaces] = useState(false);
  const [includeCode, setIncludeCode] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    input.current?.focus();
    return () => element?.close();
  }, []);

  const scoped = useMemo(
    () =>
      pages.filter(
        (page) =>
          !page.deletedAt && (allWorkspaces || page.workspaceId === workspaceId)
      ),
    [pages, allWorkspaces, workspaceId]
  );
  const sections = useMemo<Section[]>(() => {
    if (query.trim())
      return [
        {
          label: '搜尋結果',
          results: searchPages(scoped, query, {
            includeCode,
            preferWorkspace: workspaceId,
          }),
        },
      ];
    const byId = new Map(scoped.map((page) => [page.id, page]));
    const recent = recentIds.flatMap((id) => {
      const page = byId.get(id);
      return page ? [{ page, score: 0 }] : [];
    });
    const shown = new Set(recent.map((result) => result.page.id));
    const favorites = scoped
      .filter((page) => page.favorite && !shown.has(page.id))
      .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
      .slice(0, 8)
      .map((page) => ({ page, score: 0 }));
    return [
      { label: '最近開啟', results: recent },
      { label: '收藏', results: favorites },
    ].filter((section) => section.results.length);
  }, [query, scoped, includeCode, recentIds, workspaceId]);
  const flat = sections.flatMap((section) => section.results);
  const current = Math.min(active, Math.max(flat.length - 1, 0));

  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  });

  const workspaceName = (id: string) =>
    workspaces.find((workspace) => workspace.id === id)?.name ?? id;
  const open = (result: SearchResult | undefined) => {
    if (!result) return;
    onOpen(result.page, result.snippet ? searchTerms(query)[0] : undefined);
  };
  let index = -1;

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Backdrop clicks mirror Esc, which the dialog already handles.
    <dialog
      ref={dialog}
      className="cms-quick-switcher"
      aria-label="快速搜尋"
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="cms-quick-search">
        <Search size={18} aria-hidden="true" />
        <input
          ref={input}
          role="combobox"
          aria-label="搜尋筆記"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={
            flat.length ? `${listId}-${current}` : undefined
          }
          aria-autocomplete="list"
          placeholder={allWorkspaces ? '搜尋全部工作區…' : '搜尋目前工作區…'}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActive(0);
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
              event.preventDefault();
              if (!flat.length) return;
              const step = event.key === 'ArrowDown' ? 1 : -1;
              setActive((current + step + flat.length) % flat.length);
            } else if (event.key === 'Enter') {
              event.preventDefault();
              open(flat[current]);
            }
          }}
        />
        <button type="button" aria-label="關閉快速搜尋" onClick={onClose}>
          <X size={18} aria-hidden="true" />
        </button>
      </div>
      <div className="cms-quick-options">
        <label>
          <input
            type="checkbox"
            checked={allWorkspaces}
            onChange={(event) => {
              setAllWorkspaces(event.target.checked);
              setActive(0);
            }}
          />
          包含其他工作區
        </label>
        <label>
          <input
            type="checkbox"
            checked={includeCode}
            onChange={(event) => {
              setIncludeCode(event.target.checked);
              setActive(0);
            }}
          />
          搜尋程式碼區塊
        </label>
      </div>
      <div ref={list} id={listId} role="listbox" aria-label="搜尋結果">
        {sections.map((section) => (
          <div key={section.label} role="group" aria-label={section.label}>
            <div className="cms-quick-section" aria-hidden="true">
              {section.label}
            </div>
            {section.results.map((result) => {
              index++;
              const position = index;
              const trail = breadcrumb(result.page, pages);
              return (
                <button
                  type="button"
                  key={`${section.label}:${result.page.id}`}
                  id={`${listId}-${position}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={position === current}
                  onMouseMove={() => setActive(position)}
                  onClick={() => open(result)}
                >
                  {result.page.icon ? (
                    <span className="cms-page-icon" aria-hidden="true">
                      {result.page.icon}
                    </span>
                  ) : result.page.favorite && !query.trim() ? (
                    <Star size={16} aria-hidden="true" />
                  ) : (
                    <FileText size={16} aria-hidden="true" />
                  )}
                  <span className="cms-quick-text">
                    <strong>{result.page.title || '未命名筆記'}</strong>
                    <small>
                      {[
                        allWorkspaces
                          ? workspaceName(result.page.workspaceId)
                          : '',
                        ...trail,
                      ]
                        .filter(Boolean)
                        .join(' / ')}
                    </small>
                    {result.snippet && (
                      <span className="cms-quick-snippet">
                        {result.snippet.before}
                        <mark>{result.snippet.match}</mark>
                        {result.snippet.after}
                      </span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {!flat.length && (
        <p className="cms-quick-empty" role="status">
          {query.trim() ? '找不到符合的筆記' : '尚無最近開啟或收藏的筆記'}
        </p>
      )}
      <footer>
        <span>↑↓ 選擇</span>
        <span>Enter 開啟</span>
        <span>Esc 關閉</span>
      </footer>
    </dialog>
  );
}
