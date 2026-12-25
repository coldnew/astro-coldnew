import { ChevronRight, FileText, Wallet } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { homeSections } from './home-sections';
import type { NoteDraft } from './note-drafts';
import type { PostSummary } from './post-values';
import type { PagePublication } from './publication-status';

type Props = {
  workspaceName?: string;
  publishingEnabled: boolean;
  /** Set for a workspace with 帳本 on: the ledger lives in its own app. */
  ledgerUrl?: string;
  /** Publication state and public date by page id. */
  publications?: Record<string, PagePublication>;
  /** Opens the full 頁面 list, which the home only previews. */
  onPages?: () => void;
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
      <span>
        <strong>
          {page.icon && <span aria-hidden="true">{page.icon} </span>}
          {page.title || '未命名筆記'}
        </strong>
        {(chapters !== undefined || page.description) && (
          <small>
            {[chapters !== undefined && `系列 ${chapters} 篇`, page.description]
              .filter(Boolean)
              .join(' · ')}
          </small>
        )}
      </span>
      {/* Like 帳本's account rows: the figure that matters on the right. */}
      <time dateTime={at}>
        {today
          ? modified.toLocaleTimeString('zh-TW', {
              hour: '2-digit',
              minute: '2-digit',
            })
          : modified.toLocaleDateString('zh-TW')}
      </time>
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
  publishingEnabled,
  ledgerUrl,
  publications = {},
  onPages,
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
  // A writing desk, not an archive: what to write next and a few recent posts;
  // every page lives in the 頁面 list.
  const desk = homeSections(live, publications);
  const edited = [...live].sort((a, b) =>
    b.modifiedAt.localeCompare(a.modifiedAt)
  );
  const cards = publishingEnabled
    ? [...desk.drafts, ...desk.waiting]
    : edited.slice(0, 6);
  const all = (
    <button type="button" className="cms-home-all" onClick={onPages}>
      全部 {publishingEnabled ? `${desk.published} 篇` : `${live.length} 頁`} ›
    </button>
  );
  return (
    <section className="cms-workspace-home">
      {/* On a phone the top bar shows the name and switch, as in 帳本. */}
      {!phone && <h1>{workspaceName}</h1>}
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
      {ledgerUrl && (
        <a className="cms-home-app-link" href={ledgerUrl}>
          <Wallet size={20} aria-hidden="true" />
          <span>
            <strong>帳本</strong>
            <small>交易、預算與帳戶在帳本 app，這裡放這個工作區的筆記。</small>
          </span>
          <ChevronRight size={18} aria-hidden="true" />
        </a>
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
      {/* Blog: 繼續寫 already holds what you were working on. */}
      {!phone && !publishingEnabled && recentlyOpened.length > 0 && (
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
      {publishingEnabled && catalog.status === 'ready' && (
        <dl className="cms-home-stats" aria-label="寫作概況">
          <div>
            <dt>已發表</dt>
            <dd>
              {desk.published}
              <small> 篇</small>
            </dd>
          </div>
          <div>
            <dt>今年</dt>
            <dd>{desk.thisYear}</dd>
          </div>
          <div>
            <dt>草稿</dt>
            <dd>{desk.draftCount}</dd>
          </div>
          <div>
            <dt>系列</dt>
            <dd>{desk.series.length}</dd>
          </div>
        </dl>
      )}
      {cards.length > 0 && (
        <section className="cms-note-group" aria-label="繼續寫">
          <h2>繼續寫</h2>
          <div className="cms-home-cards">
            {cards.map((page) => {
              const state = publications[page.id]?.state;
              return (
                <button
                  key={page.id}
                  type="button"
                  className="cms-home-card"
                  onClick={() => onOpen(page.path)}
                >
                  <strong>{page.title || '未命名筆記'}</strong>
                  <small>
                    {publishingEnabled && (
                      <span data-state={state ?? 'draft'}>
                        {state ? '有更新未上線' : '草稿'}
                      </span>
                    )}
                    {new Date(page.modifiedAt).toLocaleDateString('zh-TW')}
                  </small>
                </button>
              );
            })}
          </div>
        </section>
      )}
      {publishingEnabled && desk.recent.length > 0 && (
        <section className="cms-note-group" aria-label="最近發表">
          <h2>最近發表</h2>
          <div className="cms-home-panel">
            {desk.recent.map((page) => {
              const at = new Date(
                publications[page.id]?.date || page.modifiedAt
              );
              return (
                <button
                  key={page.id}
                  type="button"
                  className="cms-home-dated"
                  onClick={() => onOpen(page.path)}
                >
                  <time dateTime={at.toISOString()}>
                    <b>
                      {at.getMonth() + 1}/{at.getDate()}
                    </b>
                    <small>{at.getFullYear()}</small>
                  </time>
                  <strong>{page.title}</strong>
                </button>
              );
            })}
          </div>
          {all}
        </section>
      )}
      {publishingEnabled && desk.series.length > 0 && (
        <section className="cms-note-group" aria-label="系列">
          <h2>系列</h2>
          <div className="cms-home-tiles">
            {desk.series.slice(0, 6).map(({ page, chapters, latest }) => (
              <button
                key={page.id}
                type="button"
                className="cms-home-tile"
                onClick={() => onOpen(page.path)}
              >
                <strong>{page.title}</strong>
                <small>
                  {chapters} 篇
                  {latest && ` · ${new Date(latest).getFullYear()}`}
                </small>
              </button>
            ))}
          </div>
          {desk.series.length > 6 && (
            <button type="button" className="cms-home-all" onClick={onPages}>
              全部 {desk.series.length} 個系列 ›
            </button>
          )}
        </section>
      )}
      {!publishingEnabled &&
        groupByDate(edited.slice(6, 26)).map(([label, pages]) => (
          <section key={label} className="cms-note-group" aria-label={label}>
            <h2>{label}</h2>
            <div className="cms-recent-grid">
              {pages.map((page) => (
                <NoteRow
                  key={page.id}
                  page={page}
                  at={page.modifiedAt}
                  today={label === '今天'}
                  onOpen={onOpen}
                />
              ))}
            </div>
          </section>
        ))}
      {!publishingEnabled && live.length > 26 && all}
    </section>
  );
}
