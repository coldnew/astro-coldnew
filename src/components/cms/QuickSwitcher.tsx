import { FileText, Search, Star, Wallet, X, Zap } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { type Entry, money } from './finance-app-model';
import {
  breadcrumb,
  type SearchablePage,
  type SearchResult,
  searchPages,
  searchTerms,
} from './quick-search';
import { useSearchRequest } from './use-search-request';

type Workspace = { id: string; name: string; features?: unknown[] };
/** An action ⌘K can run, e.g. 「新增頁面」. */
export type QuickCommand = {
  id: string;
  label: string;
  keywords?: string[];
  shortcut?: string;
  run: () => void;
};
type Item =
  | { kind: 'page'; result: SearchResult }
  | { kind: 'command'; command: QuickCommand }
  | { kind: 'entry'; entry: Entry; workspaceId: string };
type Section = { label: string; items: Item[] };
type RemoteHit = {
  id: string;
  workspaceId: string;
  score: number;
  snippet?: SearchResult['snippet'];
};

/**
 * Server results over every page's text, mapped onto the loaded pages; a hit
 * the list does not have yet (created moments ago) is left out.
 */
export function remoteResults(pages: SearchablePage[], hits: RemoteHit[]) {
  const byKey = new Map(
    pages.map((page) => [`${page.workspaceId}\u0000${page.id}`, page])
  );
  return hits.flatMap(({ id, workspaceId, score, snippet }) => {
    const page = byKey.get(`${workspaceId}\u0000${id}`);
    return page ? [{ page, score, snippet }] : [];
  });
}

export function matchCommands(commands: QuickCommand[], query: string) {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return commands;
  // Every word appears in the label or a keyword (`範本 會議`).
  return commands.filter((command) => {
    const texts = [command.label, ...(command.keywords ?? [])].map((text) =>
      text.toLowerCase()
    );
    return words.every((word) => texts.some((text) => text.includes(word)));
  });
}

export function QuickSwitcher({
  pages,
  workspaces,
  workspaceId,
  recentIds,
  commands = [],
  onOpen,
  onClose,
}: {
  pages: SearchablePage[];
  workspaces: Workspace[];
  workspaceId: string;
  /** Recently opened page IDs, newest first. */
  recentIds: string[];
  commands?: QuickCommand[];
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
  // Titles, paths and tags match at once from the list; page text is ranked
  // on the server and replaces those results when it arrives.
  const searching = Boolean(query.trim()) && !query.trimStart().startsWith('>');
  const remote = useSearchRequest<{ results: RemoteHit[] }>(
    searching
      ? `/api/workspace/search?${new URLSearchParams({
          q: query,
          prefer: workspaceId,
          ...(allWorkspaces ? {} : { workspace: workspaceId }),
          ...(includeCode ? { code: '1' } : {}),
        })}`
      : undefined
  );
  // 帳本's transactions, so one search covers every app.
  // shortcut: only the first workspace with 帳本 on; loop if there are several.
  const ledger = workspaces.find((item) => item.features?.includes('finance'));
  const ledgerHits = useSearchRequest<{ entries: Entry[] }>(
    searching && ledger
      ? `/api/workspace/finance/transactions?${new URLSearchParams({
          workspace: ledger.id,
          text: query.trim(),
          limit: '5',
        })}`
      : undefined
  );
  const sections = useMemo<Section[]>(() => {
    const asPages = (results: SearchResult[]) =>
      results.map((result) => ({ kind: 'page' as const, result }));
    const asCommands = (list: QuickCommand[]) =>
      list.map((command) => ({ kind: 'command' as const, command }));
    // `>` lists only actions, like a command palette.
    if (query.trimStart().startsWith('>'))
      return [
        {
          label: '動作',
          items: asCommands(
            matchCommands(commands, query.trimStart().slice(1))
          ),
        },
      ];
    if (query.trim())
      return [
        {
          label: '動作',
          items: asCommands(matchCommands(commands, query).slice(0, 4)),
        },
        {
          label: '搜尋結果',
          items: asPages(
            remote
              ? remoteResults(scoped, remote.results)
              : searchPages(scoped, query, {
                  includeCode,
                  preferWorkspace: workspaceId,
                })
          ),
        },
        {
          label: '收支',
          items: (ledgerHits?.entries ?? []).map((entry) => ({
            kind: 'entry' as const,
            entry,
            workspaceId: ledger?.id ?? '',
          })),
        },
      ].filter((section) => section.items.length);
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
      { label: '最近開啟', items: asPages(recent) },
      { label: '收藏', items: asPages(favorites) },
    ].filter((section) => section.items.length);
  }, [
    query,
    scoped,
    includeCode,
    recentIds,
    workspaceId,
    commands,
    remote,
    ledgerHits,
    ledger,
  ]);
  const flat = sections.flatMap((section) => section.items);
  const current = Math.min(active, Math.max(flat.length - 1, 0));

  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  });

  const workspaceName = (id: string) =>
    workspaces.find((workspace) => workspace.id === id)?.name ?? id;
  const open = (item: Item | undefined) => {
    if (!item) return;
    if (item.kind === 'command') {
      onClose();
      item.command.run();
      return;
    }
    if (item.kind === 'entry') {
      // 帳本 is its own app: open its 交易 searched for the same words.
      location.assign(
        `/finance?${new URLSearchParams({
          workspace: item.workspaceId,
          view: 'finance',
          tab: 'transactions',
          q: query.trim(),
        })}`
      );
      return;
    }
    const { result } = item;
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
          <span className="cms-quick-cancel" aria-hidden="true">
            取消
          </span>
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
            {section.items.map((item) => {
              index++;
              const position = index;
              if (item.kind === 'command')
                return (
                  <button
                    type="button"
                    key={`command:${item.command.id}`}
                    id={`${listId}-${position}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={position === current}
                    onMouseMove={() => setActive(position)}
                    onClick={() => open(item)}
                  >
                    <Zap size={16} aria-hidden="true" />
                    <span className="cms-quick-text">
                      <strong>{item.command.label}</strong>
                    </span>
                    {item.command.shortcut && (
                      <kbd>{item.command.shortcut}</kbd>
                    )}
                  </button>
                );
              if (item.kind === 'entry') {
                const { entry } = item;
                return (
                  <button
                    type="button"
                    key={`entry:${entry.id}`}
                    id={`${listId}-${position}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={position === current}
                    onMouseMove={() => setActive(position)}
                    onClick={() => open(item)}
                  >
                    <Wallet size={16} aria-hidden="true" />
                    <span className="cms-quick-text">
                      <strong>
                        {entry.payee || entry.memo || entry.category}
                      </strong>
                      <small>
                        {[entry.date, entry.category, entry.memo]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    <kbd>{money(entry.amount, entry.currency)}</kbd>
                  </button>
                );
              }
              const { result } = item;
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
                  onClick={() => open(item)}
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
        <span>輸入 &gt; 執行動作</span>
      </footer>
    </dialog>
  );
}
