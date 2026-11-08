import { FileText, RotateCcw, Search, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { trashedWith, trashRoots } from '../../lib/trash-pages.mjs';
import {
  type EmptyTrashResult,
  mergeEmptyTrashResults,
  type RestoreResult,
  type TrashTarget,
} from '../../lib/trash-results';
import { PurgeResults } from './TrashOperationResults';

export type TrashPage = {
  id: string;
  path: string;
  revision: string;
  title: string;
  icon?: string;
  parentId?: string;
  deletedAt?: string;
  frontmatter?: Record<string, unknown>;
};
export type TrashActionResult = {
  ok: boolean;
  message: string;
  report?: EmptyTrashResult;
  restoreReport?: RestoreResult;
};

const when = (value?: string) =>
  value
    ? new Date(value).toLocaleString('zh-TW', {
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

/**
 * The workspace's trash as a page, like Notion's: each page that was moved
 * to the trash (its sub-pages go and come back with it), with restore and
 * permanent deletion.
 */
export function TrashView<T extends TrashPage>({
  pages,
  workspaceName,
  onOpen,
  onRestore,
  onPurge,
  onEmpty,
  onRetry,
  report,
  onReport,
}: {
  report?: EmptyTrashResult;
  onReport: (report: EmptyTrashResult) => void;
  /** Every page of the workspace; only trashed ones are shown. */
  pages: T[];
  workspaceName: string;
  onOpen: (page: T) => void;
  onRestore: (page: T) => Promise<TrashActionResult | undefined>;
  onPurge: (page: T, below: number) => Promise<TrashActionResult | undefined>;
  onEmpty: (
    count: number,
    targets: TrashTarget[]
  ) => Promise<TrashActionResult | undefined>;
  onRetry: (targets: TrashTarget[]) => Promise<TrashActionResult | undefined>;
}) {
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState('');
  const [feedback, setFeedback] = useState<TrashActionResult>();
  const trashed = pages.filter((page) => page.deletedAt);
  // Sub-pages trashed with their parent are listed under it, not alone.
  const roots = trashRoots(pages).sort((a, b) =>
    (b.deletedAt ?? '').localeCompare(a.deletedAt ?? '')
  );
  const below = (page: T) => trashedWith(pages, page).length;
  const needle = search.trim().normalize('NFKC').toLowerCase();
  const matches = (page: T) =>
    (page.title || '未命名筆記')
      .normalize('NFKC')
      .toLowerCase()
      .includes(needle);
  const matchingChildren = new Map(
    roots.map((page) => [
      page.id,
      needle ? trashedWith(pages, page).filter(matches) : [],
    ])
  );
  const shown = roots.filter(
    (page) => matches(page) || matchingChildren.get(page.id)?.length
  );
  const parentTitle = (page: T) =>
    pages.find((item) => item.id === page.parentId)?.title;
  const run = async (
    key: string,
    action: () => Promise<TrashActionResult | undefined>,
    retry = false
  ) => {
    setBusy(key);
    setFeedback(undefined);
    try {
      const result = await action();
      setFeedback(result);
      if (result?.report) {
        const next = result.report;
        onReport(retry && report ? mergeEmptyTrashResults(report, next) : next);
      }
    } catch (error) {
      setFeedback({
        ok: false,
        message:
          error instanceof Error ? error.message : '操作未完成，請重試。',
      });
    } finally {
      setBusy('');
    }
  };

  return (
    <section className="cms-trash" aria-labelledby="trash-title">
      <header className="cms-trash-header">
        <h1 id="trash-title">
          <Trash2 size={24} aria-hidden="true" /> 垃圾桶
        </h1>
        <p>
          「{workspaceName}
          」中移到垃圾桶的頁面。還原會連同一起刪除的子頁面放回原處；
          永久刪除會移除 MDX 檔案，附件仍保留。未提交至 Git 的內容沒有 Git
          備份。
        </p>
        <div className="cms-trash-tools">
          <label className="cms-trash-search">
            <Search size={15} aria-hidden="true" />
            <input
              type="search"
              aria-label="搜尋垃圾桶"
              placeholder="搜尋垃圾桶"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="danger"
            disabled={!roots.length || Boolean(busy)}
            onClick={() =>
              void run('empty', () =>
                onEmpty(
                  trashed.length,
                  roots.map(({ id, path, revision, title }) => ({
                    id,
                    path,
                    revision,
                    title,
                  }))
                )
              )
            }
          >
            清空垃圾桶
          </button>
        </div>
        {needle && (
          <p role="status">
            找到 {shown.length}{' '}
            個回收群組；還原或永久刪除會處理整個群組。清空垃圾桶仍會刪除全部{' '}
            {trashed.length} 個頁面。
          </p>
        )}
      </header>
      {busy && <p role="status">正在處理，請稍候…</p>}
      {feedback && (
        <p
          role={feedback.ok ? 'status' : 'alert'}
          className={feedback.ok ? 'cms-trash-feedback' : 'cms-error'}
        >
          {feedback.message}
          {!feedback.ok && ' 請先重新檢查目前狀態；確認未完成的項目後再重試。'}
        </p>
      )}
      {feedback?.restoreReport && (
        <details className="cms-trash-results" open={!feedback.ok}>
          <summary>
            還原結果：{feedback.restoreReport.restored}／
            {feedback.restoreReport.total} 頁已確認
          </summary>
          <ul aria-label="逐頁還原結果">
            {feedback.restoreReport.results.map((page) => (
              <li key={page.id}>
                {page.title} ·{' '}
                {
                  {
                    restored: '已確認還原',
                    pending: '尚在垃圾桶',
                    changed: '版本已變更，需檢查',
                    moved: '已移至其他工作區',
                    missing: '來源不存在，不重建',
                  }[page.state]
                }
              </li>
            ))}
          </ul>
          {!feedback.ok && (
            <p>請在下方「待處理操作」檢查並繼續，已完成的頁面不會再次寫入。</p>
          )}
        </details>
      )}
      {report && (
        <PurgeResults
          report={report}
          busy={Boolean(busy)}
          onRetry={(targets) => void run('retry', () => onRetry(targets), true)}
        />
      )}
      {shown.length ? (
        <ul className="cms-trash-list" aria-label="垃圾桶中的頁面">
          {shown.map((page) => {
            const count = below(page);
            const from = parentTitle(page);
            return (
              <li key={page.id}>
                <button
                  type="button"
                  className="cms-trash-open"
                  disabled={Boolean(busy)}
                  onClick={() => onOpen(page)}
                >
                  <span className="cms-trash-icon" aria-hidden="true">
                    {page.icon || <FileText size={16} />}
                  </span>
                  <span className="cms-trash-title">
                    <strong>{page.title || '未命名筆記'}</strong>
                    <small>
                      {[
                        when(page.deletedAt) && `${when(page.deletedAt)} 刪除`,
                        count ? `含 ${count} 個子頁面` : '',
                        from ? `原在「${from}」下` : '',
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                    {Boolean(matchingChildren.get(page.id)?.length) && (
                      <small>
                        符合的子頁面：
                        {matchingChildren
                          .get(page.id)
                          ?.map((child) => child.title || '未命名筆記')
                          .join('、')}
                      </small>
                    )}
                  </span>
                </button>
                <button
                  type="button"
                  aria-label={`還原 ${page.title || '未命名筆記'}`}
                  title="還原"
                  disabled={Boolean(busy)}
                  onClick={() => void run(page.id, () => onRestore(page))}
                >
                  <RotateCcw size={15} aria-hidden="true" /> 還原
                </button>
                <button
                  type="button"
                  className="danger"
                  aria-label={`永久刪除 ${page.title || '未命名筆記'}`}
                  title="永久刪除"
                  disabled={Boolean(busy)}
                  onClick={() => void run(page.id, () => onPurge(page, count))}
                >
                  <Trash2 size={15} aria-hidden="true" /> 永久刪除
                </button>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="cms-trash-empty">
          {roots.length ? '沒有符合的頁面。' : '垃圾桶是空的。'}
        </p>
      )}
    </section>
  );
}
