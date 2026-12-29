import {
  CalendarDays,
  CalendarRange,
  ChevronDown,
  ChevronRight,
  Download,
  FileArchive,
  FileText,
  FolderPlus,
  GitBranch,
  Globe,
  Home,
  Inbox as InboxIcon,
  Library as LibraryIcon,
  ListTodo,
  MessageSquare,
  MessageSquarePlus,
  MoreHorizontal,
  Plus,
  Settings,
  ShieldCheck,
  SquarePen,
  Star,
  SunMoon,
  Trash2,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import type { ComponentProps, KeyboardEvent, SyntheticEvent } from 'react';
import { MiniCalendar } from './MiniCalendar';
import type { PostSummary } from './post-values';
import { TemplateMenu } from './TemplateMenu';
import { readThemePreference, type ThemePreference } from './theme';
import type { AiChatSummary } from './use-ai-chats';
import type { FilterMode, SortMode } from './use-page-tree';

/** Esc closes a sidebar popover and returns focus to its button. */
export function closeOnEscape(event: KeyboardEvent<HTMLDetailsElement>) {
  if (event.key !== 'Escape' || !event.currentTarget.open) return;
  event.stopPropagation();
  event.currentTarget.removeAttribute('open');
  event.currentTarget.querySelector('summary')?.focus();
}

const FILTER_LABELS: Record<FilterMode, string> = {
  all: '全部筆記',
  favorites: '收藏',
  published: 'Blog 已選用',
  drafts: '未匯出',
  trash: '垃圾桶',
};

/** 收藏: up to 12 favourite pages, one tap away. */
export function SidebarFavorites({
  pages,
  selectedPath,
  onOpen,
}: {
  pages: PostSummary[];
  selectedPath: string;
  onOpen: (path: string) => void;
}) {
  if (pages.length === 0) return null;
  return (
    <details className="cms-side-section" open>
      <summary>
        <ChevronRight size={12} aria-hidden="true" /> 收藏
      </summary>
      <ul className="cms-sidebar-chats" aria-label="收藏的頁面">
        {pages.map((page) => (
          <li key={page.path}>
            <button
              type="button"
              aria-current={page.path === selectedPath ? 'page' : undefined}
              onClick={() => onOpen(page.path)}
            >
              {page.icon ? (
                <span className="cms-page-icon" aria-hidden="true">
                  {page.icon}
                </span>
              ) : (
                <FileText size={14} aria-hidden="true" />
              )}
              <span>{page.title || '未命名'}</span>
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** AI 對話: the five latest chats, folded until a chat is open. */
export function SidebarChats({
  chats,
  open,
  activeId,
  onOpen,
  onDelete,
  onAll,
}: {
  chats: AiChatSummary[];
  open: boolean;
  activeId: string | undefined;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onAll: () => void;
}) {
  if (chats.length === 0) return null;
  return (
    // Folded until you are in a chat; a manual toggle sticks until the view changes.
    <details className="cms-side-section" open={open || undefined}>
      <summary>
        <ChevronRight size={12} aria-hidden="true" /> AI 對話
      </summary>
      <ul className="cms-sidebar-chats" aria-label="最近的 AI 對話">
        {chats.slice(0, 5).map((chat) => (
          <li key={chat.id}>
            <button
              type="button"
              aria-current={activeId === chat.id ? 'page' : undefined}
              onClick={() => onOpen(chat.id)}
            >
              <MessageSquare size={14} aria-hidden="true" />
              <span>{chat.title || '未命名對話'}</span>
            </button>
            <button
              type="button"
              className="cms-sidebar-chat-delete"
              aria-label={`刪除對話 ${chat.title || '未命名對話'}`}
              title="刪除對話"
              onClick={() => onDelete(chat.id)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </li>
        ))}
        {chats.length > 5 && (
          <li>
            <button type="button" className="cms-side-more" onClick={onAll}>
              全部對話
            </button>
          </li>
        )}
      </ul>
    </details>
  );
}

/** The 頁面 heading: active filter chip, sort and filter options, templates, new page. */
export function SidebarPagesHead({
  filter,
  onFilter,
  sort,
  onSort,
  showFilters,
  publishingEnabled,
  templates,
  disabled,
  onTemplate,
  onNew,
}: {
  /** undefined in the trash, where no filter is active. */
  filter: FilterMode | undefined;
  onFilter: (filter: FilterMode) => void;
  sort: SortMode;
  onSort: (sort: SortMode) => void;
  showFilters: boolean;
  publishingEnabled: boolean;
  templates: Pick<PostSummary, 'id' | 'title' | 'icon'>[];
  disabled: boolean;
  onTemplate: (id: string) => void;
  onNew: () => void;
}) {
  return (
    <div className="cms-side-pages-head">
      <span>頁面</span>
      {filter && filter !== 'all' && (
        <button
          type="button"
          className="cms-side-filter-chip"
          title="顯示全部筆記"
          aria-label={`清除篩選：${FILTER_LABELS[filter]}`}
          onClick={() => onFilter('all')}
        >
          {FILTER_LABELS[filter]} <X size={11} aria-hidden="true" />
        </button>
      )}
      <span className="cms-side-head-actions">
        <details className="cms-nav-options" onKeyDown={closeOnEscape}>
          <summary aria-label="檢視選項" title="排序與篩選">
            <MoreHorizontal size={14} aria-hidden="true" />
          </summary>
          <div className="cms-nav-options-panel">
            <label>
              排序
              <select
                aria-label="Sort posts"
                value={sort}
                onChange={(event) => onSort(event.target.value as SortMode)}
              >
                <option value="manual">頁面排列順序</option>
                <option value="updated">最近更新</option>
                <option value="date">日期（新到舊）</option>
                <option value="title">標題 A–Z</option>
              </select>
            </label>
            <div
              className="cms-segmented"
              role="group"
              aria-label="篩選頁面"
              hidden={!showFilters}
            >
              {(['all', 'favorites', 'published', 'drafts'] as FilterMode[])
                .filter(
                  (item) =>
                    publishingEnabled || !['published', 'drafts'].includes(item)
                )
                .map((item) => (
                  <button
                    key={item}
                    type="button"
                    aria-pressed={filter === item}
                    className={filter === item ? 'active' : ''}
                    onClick={() => onFilter(item)}
                  >
                    {item === 'favorites' ? (
                      <Star size={13} aria-hidden="true" />
                    ) : item === 'published' ? (
                      <Globe size={13} aria-hidden="true" />
                    ) : null}
                    {FILTER_LABELS[item]}
                  </button>
                ))}
            </div>
          </div>
        </details>
        <TemplateMenu
          templates={templates.map((page) => ({
            id: page.id,
            title: page.title,
            icon: page.icon,
          }))}
          disabled={disabled}
          onPick={onTemplate}
        />
        <button
          type="button"
          aria-label="新增頁面"
          title="新增頁面"
          disabled={disabled}
          onClick={onNew}
        >
          <Plus size={14} aria-hidden="true" />
        </button>
      </span>
    </div>
  );
}

/** The sidebar footer: trash, local drafts, Git, publication check, settings and appearance. */
export function SidebarFooter({
  inTrash,
  showTrash,
  publishingEnabled,
  theme,
  onTheme,
  onTrash,
  onDrafts,
  onGit,
  onCheckPublication,
  onSettings,
}: {
  inTrash: boolean;
  showTrash: boolean;
  publishingEnabled: boolean;
  theme: ThemePreference;
  onTheme: (theme: ThemePreference) => void;
  onTrash: () => void;
  onDrafts: () => void;
  onGit: () => void;
  onCheckPublication: () => void;
  onSettings: () => void;
}) {
  return (
    <footer className="cms-side-footer">
      <button
        type="button"
        title="垃圾桶"
        className={inTrash ? 'active' : ''}
        hidden={!showTrash}
        onClick={onTrash}
      >
        <Trash2 size={15} aria-hidden="true" />{' '}
        <span className="cms-side-label">垃圾桶</span>
      </button>
      <button type="button" title="本機草稿" onClick={onDrafts}>
        <FileText size={15} aria-hidden="true" />{' '}
        <span className="cms-side-label">本機草稿</span>
      </button>
      <button type="button" title="Git 版本與變更" onClick={onGit}>
        <GitBranch size={15} aria-hidden="true" />{' '}
        <span className="cms-side-label">Git 版本與變更</span>
      </button>
      <button
        hidden={!publishingEnabled}
        type="button"
        title="檢查下次發布內容"
        onClick={onCheckPublication}
      >
        <ShieldCheck size={15} aria-hidden="true" />{' '}
        <span className="cms-side-label">檢查下次發布內容</span>
      </button>
      <div className="cms-side-footer-row">
        <button type="button" title="設定" onClick={onSettings}>
          <Settings size={15} aria-hidden="true" />{' '}
          <span className="cms-side-label">設定</span>
        </button>
        <label className="cms-theme-picker" title="外觀">
          <SunMoon size={15} aria-hidden="true" />
          <select
            aria-label="外觀"
            value={theme}
            onChange={(event) =>
              onTheme(readThemePreference(event.target.value))
            }
          >
            <option value="system">跟隨系統</option>
            <option value="light">淺色</option>
            <option value="dark">深色</option>
          </select>
        </label>
      </div>
    </footer>
  );
}

/** A press outside an open menu closes it, as with other menus. */
function closeOnOutsidePress(event: SyntheticEvent<HTMLDetailsElement>) {
  const menu = event.currentTarget;
  if (!menu.open) return;
  const close = (press: PointerEvent) => {
    if (press.target instanceof Node && menu.contains(press.target)) return;
    menu.removeAttribute('open');
    document.removeEventListener('pointerdown', close, true);
  };
  document.addEventListener('pointerdown', close, true);
}

/** The sidebar heading: workspace switcher, workspace menu and new note. */
export function SidebarHeader({
  name,
  workspaces,
  workspaceId,
  disabled,
  onSwitch,
  onClose,
  onSettings,
  onNewWorkspace,
  onLeetCode,
  onNotion,
  onExport,
  onBlueprint,
  onNew,
}: {
  name: string | undefined;
  workspaces: { id: string; name: string }[];
  workspaceId: string;
  disabled: boolean;
  onSwitch: (id: string) => void;
  /** Closes the phone sidebar after a menu choice. */
  onClose: () => void;
  onSettings: () => void;
  onNewWorkspace: () => void;
  /** Only for a workspace with the LeetCode feature. */
  onLeetCode: (() => void) | undefined;
  onNotion: () => void;
  onExport: () => void;
  onBlueprint: () => void;
  onNew: () => void;
}) {
  return (
    <div className="cms-sidebar-header">
      <span className="cms-workspace-icon" aria-hidden="true">
        {name?.slice(0, 1).toUpperCase()}
      </span>
      <div className="cms-sidebar-workspace-picker">
        <select
          id="notes-workspace"
          aria-label="切換工作區"
          value={workspaceId}
          disabled={disabled}
          onChange={(event) => onSwitch(event.target.value)}
        >
          {workspaces.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <ChevronDown size={16} aria-hidden="true" />
      </div>
      <details
        className="cms-workspace-menu"
        onKeyDown={closeOnEscape}
        onToggle={closeOnOutsidePress}
      >
        <summary aria-label="工作區選項" title="工作區選項">
          <MoreHorizontal size={18} aria-hidden="true" />
        </summary>
        <div role="menu" aria-label="工作區選項">
          {(
            [
              [Settings, '工作區設定…', onSettings],
              [FolderPlus, '建立工作區…', onNewWorkspace],
              ...(onLeetCode
                ? ([[Download, '匯入 LeetCode 題目…', onLeetCode]] as const)
                : []),
              [FileArchive, '匯入 Notion 匯出 Zip…', onNotion],
              [Download, '匯出工作區內容 Zip', onExport],
              [Upload, '匯出此工作區為藍圖…', onBlueprint],
            ] as const
          ).map(([Icon, label, run]) => (
            <button
              key={label}
              type="button"
              role="menuitem"
              onClick={(event) => {
                event.currentTarget.closest('details')?.removeAttribute('open');
                onClose();
                run();
              }}
            >
              <Icon size={15} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
      </details>
      <button
        type="button"
        aria-label="新增筆記"
        title="新增筆記"
        disabled={disabled}
        onClick={onNew}
      >
        <SquarePen size={18} aria-hidden="true" />
      </button>
    </div>
  );
}

/** The sidebar's quick actions: home, today (with a day picker), 待辦, 理財, capture, chat, library. */
export function SidebarQuickNav({
  view,
  showHome,
  finance,
  calendar,
  onHome,
  onToday,
  onPickDay,
  onTasks,
  onFinance,
  onCapture,
  onNewChat,
  onLibrary,
}: {
  view: string;
  showHome: boolean;
  finance: boolean;
  calendar: Omit<ComponentProps<typeof MiniCalendar>, 'onPick'>;
  onHome: () => void;
  onToday: () => void;
  onPickDay: (day: string) => void;
  onTasks: () => void;
  onFinance: () => void;
  onCapture: () => void;
  onNewChat: () => void;
  onLibrary: () => void;
}) {
  return (
    <nav className="cms-side-nav" aria-label="快速動作">
      {showHome && (
        <button
          className="cms-home-nav cms-on-tabbar"
          type="button"
          onClick={onHome}
        >
          <Home size={16} aria-hidden="true" /> 工作區首頁
        </button>
      )}
      <div className="cms-side-row">
        <button
          className="cms-home-nav"
          type="button"
          title="今天的每日筆記（⌘⇧D）"
          onClick={onToday}
        >
          <CalendarDays size={16} aria-hidden="true" /> 今天
        </button>
        {/* Other days are one click away instead of a calendar that
        always takes a fifth of the sidebar. */}
        <details className="cms-daily-picker" onKeyDown={closeOnEscape}>
          <summary aria-label="選擇每日筆記日期" title="選擇每日筆記日期">
            <CalendarRange size={14} aria-hidden="true" />
          </summary>
          <div className="cms-daily-popover">
            <MiniCalendar
              {...calendar}
              onPick={(day) => {
                document
                  .querySelector('.cms-daily-picker')
                  ?.removeAttribute('open');
                onPickDay(day);
              }}
            />
          </div>
        </details>
      </div>
      <button
        className="cms-home-nav cms-on-tabbar"
        type="button"
        aria-current={view === 'tasks' ? 'page' : undefined}
        onClick={onTasks}
      >
        <ListTodo size={16} aria-hidden="true" /> 待辦
      </button>
      {finance && (
        <button
          className="cms-home-nav"
          type="button"
          aria-current={view === 'finance' ? 'page' : undefined}
          onClick={onFinance}
        >
          <Wallet size={16} aria-hidden="true" /> 理財
        </button>
      )}
      {/* Desktop shows these three as one icon row (cms-sidebar-nav.css). */}
      <div className="cms-side-icons">
        <button
          className="cms-home-nav"
          type="button"
          title="快速記錄到收件匣（⌥⌘N）"
          onClick={onCapture}
        >
          <InboxIcon size={16} aria-hidden="true" />{' '}
          <span className="cms-side-label">快速記錄</span>
        </button>
        <button
          className="cms-home-nav"
          type="button"
          title="新對話"
          onClick={onNewChat}
        >
          <MessageSquarePlus size={16} aria-hidden="true" />{' '}
          <span className="cms-side-label">新對話</span>
        </button>
        <button
          className="cms-home-nav"
          type="button"
          title="頁面庫"
          aria-current={view === 'library' ? 'page' : undefined}
          onClick={onLibrary}
        >
          <LibraryIcon size={16} aria-hidden="true" />{' '}
          <span className="cms-side-label">頁面庫</span>
        </button>
      </div>
    </nav>
  );
}
