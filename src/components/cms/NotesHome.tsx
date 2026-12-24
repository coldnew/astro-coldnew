import { ChevronDown, FileText } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import type { NoteDraft } from './note-drafts';
import type { PostSummary } from './post-values';

type Props = {
  workspaceName?: string;
  /** On a phone the large title switches between these, as in Notes' folders. */
  workspaces?: { id: string; name: string }[];
  workspaceId?: string;
  onSwitchWorkspace?: (id: string) => void;
  publishingEnabled: boolean;
  busy: boolean;
  onNew: () => void;
  /** This workspace's new notes whose save was never confirmed. */
  unsaved: NoteDraft[];
  onRestore: (draft: NoteDraft) => void;
  onDelete: (draft: NoteDraft) => void;
  recentlyOpened: PostSummary[];
  posts: PostSummary[];
  onOpen: (path: string) => void;
  /** Phones: a search field above the list (the tab bar has 頁面 and 新筆記). */
  catalog: {
    status: 'loading' | 'ready' | 'failed';
    hasSnapshot: boolean;
    error: string;
  };
  onRetryCatalog: () => void;
};

const PHONE = '(pointer: coarse) and (max-width: 640px)';
const subscribePhone = (change: () => void) => {
  const media = matchMedia(PHONE);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
};
const usePhone = () =>
  useSyncExternalStore(
    subscribePhone,
    () => matchMedia(PHONE).matches,
    () => false
  );

const DAY = 86_400_000;
/** Apple Notes-style sections, newest first: 今天, 前 7 天, 前 30 天, then by year. */
export function groupByDate(
  pages: PostSummary[],
  now = new Date(),
  when: (page: PostSummary) => string = (page) => page.modifiedAt
) {
  const today = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate()
  ).getTime();
  const groups = new Map<string, PostSummary[]>();
  const key = new Map(
    pages.map((page) => [page.id, new Date(when(page)).getTime() || 0])
  );
  for (const page of [...pages].sort(
    (a, b) => (key.get(b.id) ?? 0) - (key.get(a.id) ?? 0)
  )) {
    const time = key.get(page.id) ?? 0;
    const label =
      time >= today
        ? '今天'
        : time >= today - 7 * DAY
          ? '前 7 天'
          : time >= today - 30 * DAY
            ? '前 30 天'
            : `${new Date(time).getFullYear()} 年`;
    groups.set(label, [...(groups.get(label) ?? []), page]);
  }
  return [...groups];
}

function NoteRow({
  page,
  today,
  onOpen,
  chapters,
  at,
}: {
  page: PostSummary;
  /** The time the row is sorted and labelled by. */
  at: string;
  today: boolean;
  onOpen: (path: string) => void;
  /** Set on a series page: how many chapters sit under it. */
  chapters?: number;
}) {
  const modified = new Date(at);
  return (
    <button
      className="cms-note-row"
      type="button"
      onClick={() => onOpen(page.path)}
    >
      <strong>
        {page.icon && <span aria-hidden="true">{page.icon} </span>}
        {page.title || '未命名筆記'}
      </strong>
      <small>
        {today
          ? modified.toLocaleTimeString('zh-TW', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : modified.toLocaleDateString('zh-TW')}
        {chapters !== undefined && ` · 系列 ${chapters} 篇`}
        {page.description && ` · ${page.description}`}
      </small>
    </button>
  );
}

function PageCard({
  page,
  note,
  onOpen,
}: {
  page: PostSummary;
  note: string;
  onOpen: (path: string) => void;
}) {
  return (
    <button
      className="cms-recent-page"
      type="button"
      onClick={() => onOpen(page.path)}
    >
      <span className="cms-recent-icon">
        {page.icon ? (
          <span aria-hidden="true">{page.icon}</span>
        ) : (
          <FileText size={26} strokeWidth={1.4} aria-hidden="true" />
        )}
      </span>
      <strong>{page.title}</strong>
      <small>{note}</small>
    </button>
  );
}

/** A workspace's home: new note, unsaved drafts, recent pages (moved out of CmsApp, MNT04). */
export function NotesHome({
  workspaceName,
  workspaces = [],
  workspaceId,
  onSwitchWorkspace,
  publishingEnabled,
  busy,
  onNew,
  unsaved,
  onRestore,
  onDelete,
  recentlyOpened,
  posts,
  onOpen,
  catalog,
  onRetryCatalog,
}: Props) {
  const phone = usePhone();
  const live = posts.filter((page) => !page.deletedAt);
  // Blog posts go by publish date; a series by its newest chapter's.
  const dated = (page: PostSummary) =>
    typeof page.frontmatter?.date === 'string' ? page.frontmatter.date : '';
  const when = (page: PostSummary) =>
    !publishingEnabled
      ? page.modifiedAt
      : dated(page) ||
        live
          .filter((child) => child.parentId === page.id)
          .map(dated)
          .sort()
          .at(-1) ||
        page.modifiedAt;
  return (
    <section className="cms-workspace-home">
      {phone && workspaces.length > 1 && onSwitchWorkspace ? (
        <h1>
          <label className="cms-home-title">
            {workspaceName}
            <ChevronDown size={22} aria-hidden="true" />
            <select
              aria-label="切換工作區"
              value={workspaceId}
              disabled={busy}
              onChange={(event) => onSwitchWorkspace(event.target.value)}
            >
              {workspaces.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
        </h1>
      ) : (
        <h1>{workspaceName}</h1>
      )}
      {!phone && (
        <p>
          {publishingEnabled
            ? '在這裡撰寫與整理文章，準備好後再發布選定版本。草稿與子頁面不會自動公開。'
            : '記錄想法、整理文件。這個工作區的筆記保持私人。'}
        </p>
      )}
      {!phone && (
        <button type="button" disabled={busy} onClick={onNew}>
          建立筆記
        </button>
      )}
      {unsaved.length > 0 && (
        <section className="cms-unsaved-drafts" aria-label="未儲存的新筆記">
          <h2>未儲存的新筆記</h2>
          <p>這些內容尚未完成儲存確認，請還原草稿檢查或重試。</p>
          <ul>
            {unsaved.map((draft) => (
              <li key={draft.key}>
                <span>
                  <strong>{String(draft.form.title || '未命名筆記')}</strong>
                  <small>
                    {new Date(draft.updatedAt).toLocaleString('zh-TW')}
                    {' · '}
                    {draft.markdown.slice(0, 60) || '（空白）'}
                  </small>
                </span>
                <button type="button" onClick={() => onRestore(draft)}>
                  繼續編輯
                </button>
                <button type="button" onClick={() => onDelete(draft)}>
                  刪除
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {!phone && recentlyOpened.length > 0 && (
        <>
          <h2>最近開啟</h2>
          <div className="cms-recent-grid">
            {recentlyOpened.map((page) => (
              <PageCard
                key={page.id}
                page={page}
                note="最近開啟"
                onOpen={onOpen}
              />
            ))}
          </div>
        </>
      )}
      {!phone && <h2>最近編輯</h2>}
      {catalog.status === 'loading' && <p role="status">正在讀取筆記清單…</p>}
      {catalog.status === 'failed' && (
        <aside className="cms-catalog-error" aria-label="筆記清單讀取失敗">
          <p role="alert">
            {catalog.hasSnapshot
              ? '筆記清單更新失敗，目前顯示上次成功讀取的內容。'
              : '尚未讀取到筆記清單，無法判斷工作區是否為空。'}{' '}
            {catalog.error}
          </p>
          <button type="button" onClick={onRetryCatalog}>
            重新讀取筆記清單
          </button>
        </aside>
      )}
      {catalog.status === 'ready' && live.length === 0 && (
        <p>這個工作區還沒有筆記。可建立新筆記，或從其他工作區移入頁面。</p>
      )}
      {phone ? (
        groupByDate(live, new Date(), when).map(([label, pages]) => (
          <section key={label} className="cms-note-group" aria-label={label}>
            <h2>{label}</h2>
            <div className="cms-recent-grid">
              {pages.map((page) => (
                <NoteRow
                  key={page.id}
                  page={page}
                  at={when(page)}
                  today={label === '今天'}
                  onOpen={onOpen}
                  chapters={
                    page.frontmatter?.seriesSlug
                      ? live.filter((child) => child.parentId === page.id)
                          .length
                      : undefined
                  }
                />
              ))}
            </div>
          </section>
        ))
      ) : (
        <div className="cms-recent-grid">
          {live
            .sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt))
            .slice(0, 8)
            .map((page) => (
              <PageCard
                key={page.id}
                page={page}
                note={`${new Date(page.modifiedAt).toLocaleDateString('zh-TW')} 編輯`}
                onOpen={onOpen}
              />
            ))}
        </div>
      )}
    </section>
  );
}
