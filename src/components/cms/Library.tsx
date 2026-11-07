import {
  Columns3,
  FileText,
  FolderInput,
  Library as LibraryIcon,
  MessageSquare,
  PanelLeft,
  Smile,
  Star,
  Trash2,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import {
  LIBRARY_COLUMNS,
  type LibraryColumn,
  type LibraryPage,
  type LibraryQuery,
  type LibraryTab,
  libraryRows,
  libraryTags,
  tagList,
} from './library-model';
import { normalizeIcon } from './PageDecor';
import { breadcrumb } from './quick-search';

type Workspace = { id: string; name: string };
type Chat = { id: string; title: string; updatedAt: string };
export type SidebarSection = { key: string; label: string; visible: boolean };

const TABS: [LibraryTab, string][] = [
  ['all', '全部'],
  ['recents', '最近'],
  ['favorites', '收藏'],
  ['private', '私人'],
  ['published', '已發布'],
  ['chats', 'AI 對話'],
];
const COLUMN_LABELS: Record<LibraryColumn, string> = {
  workspace: '工作區',
  location: '位置',
  edited: '最後編輯',
  visited: '最後開啟',
  tags: '標籤',
  status: '狀態',
};
const PREFS = 'notes-library-prefs';
const when = (iso?: string) =>
  iso
    ? new Date(iso).toLocaleString('zh-TW', {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

function readPrefs(): { query: LibraryQuery; columns: LibraryColumn[] } {
  const fallback = {
    query: {
      tab: 'all',
      search: '',
      workspace: '',
      tag: '',
      sort: 'edited',
    } as LibraryQuery,
    columns: ['workspace', 'location', 'edited', 'visited'] as LibraryColumn[],
  };
  try {
    const saved = JSON.parse(localStorage.getItem(PREFS) ?? 'null');
    if (!saved) return fallback;
    return {
      query: { ...fallback.query, ...saved.query, search: '' },
      columns: (saved.columns ?? fallback.columns).filter((column: string) =>
        (LIBRARY_COLUMNS as readonly string[]).includes(column)
      ),
    };
  } catch {
    return fallback;
  }
}

/** Notion-style Library: every page in one place, with bulk actions. */
export function Library<T extends LibraryPage>({
  pages,
  workspaces,
  visited,
  chats = [],
  sidebarSections,
  onOpen,
  onOpenChat,
  onDeleteChat,
  initialTab,
  onFavorite,
  onMove,
  onIcon,
  onTrash,
  onSidebarChange,
}: {
  pages: T[];
  workspaces: Workspace[];
  visited: Record<string, string>;
  chats?: Chat[];
  sidebarSections: SidebarSection[];
  onOpen: (path: string) => void;
  onOpenChat?: (id: string) => void;
  onDeleteChat?: (id: string) => void;
  /** Open on this tab (e.g. from the sidebar's chat list). */
  initialTab?: LibraryQuery['tab'];
  onFavorite: (pages: T[], favorite: boolean) => Promise<void>;
  onMove: (pages: T[], workspaceId: string) => Promise<void>;
  onIcon: (pages: T[], icon: string) => Promise<void>;
  onTrash: (pages: T[]) => Promise<void>;
  onSidebarChange: (key: string, visible: boolean) => void;
}) {
  const [{ query, columns }, setPrefs] = useState(readPrefs);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState<'columns' | 'sidebar' | 'icon' | null>(
    null
  );
  const [icon, setIcon] = useState('');
  const [busy, setBusy] = useState('');
  const [message, setMessage] = useState('');
  const save = (next: { query: LibraryQuery; columns: LibraryColumn[] }) => {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS, JSON.stringify(next));
    } catch {
      /* Preferences are a convenience only. */
    }
  };
  const setQuery = (patch: Partial<LibraryQuery>) => {
    save({ query: { ...query, ...patch }, columns });
    setSelected(new Set());
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: only when asked for a tab
  useEffect(() => {
    if (initialTab && initialTab !== query.tab) setQuery({ tab: initialTab });
  }, [initialTab]);
  const rows = useMemo(
    () => libraryRows(pages, visited, query),
    [pages, visited, query]
  );
  const tags = useMemo(() => libraryTags(pages), [pages]);
  const chosen = rows.filter((row) => selected.has(row.id));
  const workspaceName = (id: string) =>
    workspaces.find((workspace) => workspace.id === id)?.name ?? id;
  const run = async (label: string, action: () => Promise<void>) => {
    setBusy(label);
    setMessage('');
    try {
      await action();
      setMessage(`${label}：已處理 ${chosen.length} 頁`);
      setSelected(new Set());
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy('');
      setPanel(null);
    }
  };
  const allChecked = rows.length > 0 && chosen.length === rows.length;
  const chatRows = chats
    .filter((chat) =>
      chat.title
        .normalize('NFKC')
        .toLowerCase()
        .includes(query.search.normalize('NFKC').toLowerCase())
    )
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return (
    <section className="cms-library" aria-labelledby="library-title">
      <header className="cms-library-header">
        <h1 id="library-title">
          <LibraryIcon size={26} aria-hidden="true" /> 頁面庫
        </h1>
        <p>所有工作區的頁面都在這裡；動作直接寫回各頁的 MDX。</p>
      </header>
      <div className="cms-library-tabs" role="tablist" aria-label="頁面庫分類">
        {TABS.map(([tab, label]) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={query.tab === tab}
            onClick={() => setQuery({ tab })}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="cms-library-toolbar">
        <input
          type="search"
          aria-label="以標題搜尋頁面"
          placeholder="以標題搜尋…"
          value={query.search}
          onChange={(event) => setQuery({ search: event.target.value })}
        />
        {query.tab !== 'chats' && (
          <>
            <select
              aria-label="工作區篩選"
              value={query.workspace}
              onChange={(event) => setQuery({ workspace: event.target.value })}
            >
              <option value="">所有工作區</option>
              {workspaces.map((workspace) => (
                <option key={workspace.id} value={workspace.id}>
                  {workspace.name}
                </option>
              ))}
            </select>
            <select
              aria-label="標籤篩選"
              value={query.tag}
              onChange={(event) => setQuery({ tag: event.target.value })}
            >
              <option value="">所有標籤</option>
              {tags.map((tag) => (
                <option key={tag} value={tag}>
                  {tag}
                </option>
              ))}
            </select>
            <select
              aria-label="排序"
              value={query.sort}
              onChange={(event) =>
                setQuery({ sort: event.target.value as LibraryQuery['sort'] })
              }
            >
              <option value="manual">預設順序</option>
              <option value="edited">最後編輯</option>
              <option value="visited">最後開啟</option>
              <option value="title">標題</option>
            </select>
          </>
        )}
        <button
          type="button"
          aria-expanded={panel === 'columns'}
          onClick={() => setPanel(panel === 'columns' ? null : 'columns')}
        >
          <Columns3 size={16} aria-hidden="true" /> 欄位
        </button>
        <button
          type="button"
          aria-expanded={panel === 'sidebar'}
          onClick={() => setPanel(panel === 'sidebar' ? null : 'sidebar')}
        >
          <PanelLeft size={16} aria-hidden="true" /> 側欄
        </button>
      </div>
      {panel === 'columns' && (
        <fieldset className="cms-library-panel">
          <legend>顯示欄位</legend>
          {LIBRARY_COLUMNS.map((column) => (
            <label key={column}>
              <input
                type="checkbox"
                checked={columns.includes(column)}
                onChange={(event) =>
                  save({
                    query,
                    columns: event.target.checked
                      ? LIBRARY_COLUMNS.filter(
                          (item) => item === column || columns.includes(item)
                        )
                      : columns.filter((item) => item !== column),
                  })
                }
              />
              {COLUMN_LABELS[column]}
            </label>
          ))}
        </fieldset>
      )}
      {panel === 'sidebar' && (
        <fieldset className="cms-library-panel">
          <legend>在側欄顯示</legend>
          {sidebarSections.map((section) => (
            <label key={section.key}>
              <input
                type="checkbox"
                checked={section.visible}
                onChange={(event) =>
                  onSidebarChange(section.key, event.target.checked)
                }
              />
              {section.label}
            </label>
          ))}
          <small>隱藏的項目仍可在頁面庫中找到。</small>
        </fieldset>
      )}

      {query.tab === 'chats' ? (
        <ul className="cms-library-chats" aria-label="AI 對話">
          {chatRows.length === 0 && <li className="empty">還沒有 AI 對話。</li>}
          {chatRows.map((chat) => (
            <li key={chat.id}>
              <button type="button" onClick={() => onOpenChat?.(chat.id)}>
                <MessageSquare size={16} aria-hidden="true" />
                <span>{chat.title || '未命名對話'}</span>
                <small>{when(chat.updatedAt)}</small>
              </button>
              {onDeleteChat && (
                <button
                  type="button"
                  className="cms-library-chat-delete"
                  aria-label={`刪除對話 ${chat.title || '未命名對話'}`}
                  title="刪除對話"
                  onClick={() => onDeleteChat(chat.id)}
                >
                  <Trash2 size={15} aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <>
          {chosen.length > 0 && (
            <div
              className="cms-library-bulk"
              role="toolbar"
              aria-label="已選取頁面的動作"
            >
              <span>已選取 {chosen.length} 頁</span>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => run('加入收藏', () => onFavorite(chosen, true))}
              >
                <Star size={15} aria-hidden="true" /> 加入收藏
              </button>
              <button
                type="button"
                disabled={Boolean(busy)}
                onClick={() => run('取消收藏', () => onFavorite(chosen, false))}
              >
                取消收藏
              </button>
              <label>
                <FolderInput size={15} aria-hidden="true" />
                <select
                  aria-label="移到工作區"
                  value=""
                  disabled={Boolean(busy)}
                  onChange={(event) => {
                    const target = event.target.value;
                    if (target)
                      void run('移動工作區', () => onMove(chosen, target));
                  }}
                >
                  <option value="">移到工作區…</option>
                  {workspaces.map((workspace) => (
                    <option key={workspace.id} value={workspace.id}>
                      {workspace.name}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={Boolean(busy)}
                aria-expanded={panel === 'icon'}
                onClick={() => setPanel(panel === 'icon' ? null : 'icon')}
              >
                <Smile size={15} aria-hidden="true" /> 設定圖示
              </button>
              <button
                type="button"
                className="danger"
                disabled={Boolean(busy)}
                onClick={() => {
                  if (
                    window.confirm(
                      `將 ${chosen.length} 頁移到垃圾桶？可從垃圾桶還原。`
                    )
                  )
                    void run('移到垃圾桶', () => onTrash(chosen));
                }}
              >
                <Trash2 size={15} aria-hidden="true" /> 移到垃圾桶
              </button>
              {panel === 'icon' && (
                <form
                  onSubmit={(event) => {
                    event.preventDefault();
                    const value = icon.trim() ? normalizeIcon(icon) : '';
                    if (icon.trim() && !value) {
                      setMessage('圖示必須是一個 emoji');
                      return;
                    }
                    void run(value ? '設定圖示' : '移除圖示', () =>
                      onIcon(chosen, value)
                    );
                  }}
                >
                  <input
                    aria-label="批次圖示"
                    placeholder="emoji，留白則移除"
                    value={icon}
                    onChange={(event) => setIcon(event.target.value)}
                  />
                  <button type="submit">套用</button>
                </form>
              )}
            </div>
          )}
          {message && (
            <p className="cms-library-message" role="status">
              {message}
            </p>
          )}
          <div className="cms-library-table-wrap">
            <table className="cms-library-table">
              <thead>
                <tr>
                  <th scope="col">
                    <input
                      type="checkbox"
                      aria-label="選取全部"
                      checked={allChecked}
                      onChange={() =>
                        setSelected(
                          allChecked
                            ? new Set()
                            : new Set(rows.map((row) => row.id))
                        )
                      }
                    />
                  </th>
                  <th scope="col">標題</th>
                  {columns.map((column) => (
                    <th key={column} scope="col">
                      {COLUMN_LABELS[column]}
                    </th>
                  ))}
                  <th scope="col">
                    <span className="cms-sr-only">收藏</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} aria-selected={selected.has(row.id)}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={`選取 ${row.title}`}
                        checked={selected.has(row.id)}
                        onChange={() => {
                          const next = new Set(selected);
                          if (next.has(row.id)) next.delete(row.id);
                          else next.add(row.id);
                          setSelected(next);
                        }}
                      />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="cms-library-title"
                        onClick={() => onOpen(row.path)}
                      >
                        {row.icon ? (
                          <span aria-hidden="true">{row.icon}</span>
                        ) : (
                          <FileText size={15} aria-hidden="true" />
                        )}
                        <span>{row.title || '未命名筆記'}</span>
                      </button>
                    </td>
                    {columns.map((column) => (
                      <td key={column} data-column={column}>
                        {column === 'workspace'
                          ? workspaceName(row.workspaceId)
                          : column === 'location'
                            ? breadcrumb(row as never, pages as never).join(
                                ' / '
                              ) || '—'
                            : column === 'edited'
                              ? when(row.modifiedAt)
                              : column === 'visited'
                                ? when(visited[row.id])
                                : column === 'tags'
                                  ? tagList(row.tags).join('、') || '—'
                                  : row.published
                                    ? '已發布'
                                    : '私人'}
                      </td>
                    ))}
                    <td>
                      <button
                        type="button"
                        className="cms-library-star"
                        aria-label={
                          row.favorite
                            ? `取消收藏 ${row.title}`
                            : `收藏 ${row.title}`
                        }
                        aria-pressed={Boolean(row.favorite)}
                        onClick={() => void onFavorite([row], !row.favorite)}
                      >
                        <Star
                          size={15}
                          fill={row.favorite ? 'currentColor' : 'none'}
                        />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.length === 0 && (
              <p className="cms-library-empty">沒有符合的頁面。</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
