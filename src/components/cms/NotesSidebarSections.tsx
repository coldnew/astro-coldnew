import {
  ChevronRight,
  FileText,
  GitBranch,
  Globe,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Settings,
  ShieldCheck,
  Star,
  SunMoon,
  Trash2,
  X,
} from 'lucide-react';
import type { KeyboardEvent } from 'react';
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
