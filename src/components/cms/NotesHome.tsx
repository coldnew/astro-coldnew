import { FileText } from 'lucide-react';
import type { NoteDraft } from './note-drafts';
import type { PostSummary } from './post-values';

type Props = {
  workspaceName?: string;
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
  catalog: {
    status: 'loading' | 'ready' | 'failed';
    hasSnapshot: boolean;
    error: string;
  };
  onRetryCatalog: () => void;
};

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
  return (
    <section className="cms-workspace-home">
      <h1>{workspaceName}</h1>
      <p>
        {publishingEnabled
          ? '在這裡撰寫與整理文章，準備好後再發布選定版本。草稿與子頁面不會自動公開。'
          : '記錄想法、整理文件。這個工作區的筆記保持私人。'}
      </p>
      <button type="button" disabled={busy} onClick={onNew}>
        建立筆記
      </button>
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
      {recentlyOpened.length > 0 && (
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
      <h2>最近編輯</h2>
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
      {catalog.status === 'ready' && !posts.some((page) => !page.deletedAt) && (
        <p>這個工作區還沒有筆記。可建立新筆記，或從其他工作區移入頁面。</p>
      )}
      <div className="cms-recent-grid">
        {[...posts]
          .filter((page) => !page.deletedAt)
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
    </section>
  );
}
