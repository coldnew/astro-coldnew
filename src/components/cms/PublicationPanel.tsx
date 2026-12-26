import { useCallback, useEffect, useRef, useState } from 'react';
import { blogCalendarDate } from '../../lib/blog-date';
import { AnnotationPublicationReview } from './AnnotationPublicationReview';
import { foldDiff, lineDiff } from './line-diff';

export type PublicationEntry = {
  pageId: string;
  snapshot: string;
  exportPath: string;
  url: string;
  publishedAt: string;
  metadata: Record<string, any>;
};
type State = {
  publication: PublicationEntry | null;
  previousPublication?: PublicationEntry | null;
  changed: boolean;
  /** Public parts that differ from the selected snapshot. */
  changes?: PublicChange[];
  /** Set when the page sits under a series page: the tree gives its number. */
  series?: { series: string; seriesOrder: number; title: string } | null;
  /** What changed since the selected snapshot, for review before republishing. */
  review?: {
    markdown?: { before: string; after: string };
    metadata?: { key: string; before: unknown; after: unknown }[];
    assets?: { added: string[]; removed: string[]; changed: string[] };
  };
};
type PublicChange = 'markdown' | 'metadata' | 'assets';
type Deployment = {
  page?: 'live' | 'deploying' | 'pending' | 'failed' | 'unknown' | 'private';
  pending: boolean;
  siteUrl: string;
  job: null | {
    state: 'running' | 'succeeded' | 'failed' | 'interrupted';
    stage?: string;
    startedAt?: string;
    finishedAt?: string;
    error?: string;
    log?: string[];
    source?: { commit: string | null; dirty: boolean | null };
  };
  live: null | { at: string };
};
export const STAGE_LABELS: Record<string, string> = {
  building: '建置網站',
  verifying: '檢查發布內容',
  syncing: '整理輸出',
  committing: '建立部署版本',
  pushing: '推送到 GitHub',
  'waiting-live': '等待 GitHub Pages 上線',
  live: '已上線',
};
const PAGE_LABELS: Record<NonNullable<Deployment['page']>, string> = {
  live: '已上線',
  deploying: '上線中',
  pending: '有更新尚未上線',
  failed: '上線失敗',
  unknown: '線上狀態待確認',
  private: '未公開',
};
const CHANGE_LABELS: Record<PublicChange, string> = {
  markdown: '正文',
  metadata: '公開屬性',
  assets: '附件',
};
type Props = {
  path: string;
  revision: string;
  title: string;
  description: string;
  /** The note's own tags (comma separated), used until a publication exists. */
  tags?: string;
  blocked: boolean;
  canPublish?: boolean;
  onPublicationState?: (value: {
    path: string;
    publication: PublicationEntry | null;
  }) => void;
  onEditSummary: () => void;
  summaryReviewRequired?: boolean;
  onReviewSummary?: () => void;
  onChanged: () => Promise<void>;
  annotations?: unknown[];
  notByAi?: unknown;
  markdown?: string;
  annotationDisabled?: boolean;
  onAnnotationsChange?: (values: unknown[]) => void;
};
export function PublicationPanel({
  path,
  revision,
  title,
  description,
  tags = '',
  blocked,
  canPublish = true,
  summaryReviewRequired = false,
  onEditSummary,
  onReviewSummary,
  onPublicationState,
  onChanged,
  annotations = [],
  notByAi,
  markdown = '',
  annotationDisabled = false,
  onAnnotationsChange,
}: Props) {
  const [state, setState] = useState<State>({
    publication: null,
    changed: false,
  });
  const [fields, setFields] = useState({
    title,
    description,
    slug: '',
    // Blank until published: the first publish is dated when it goes public.
    date: '',
    tags,
    series: '',
    seriesOrder: '',
    seriesLabel: '',
  });
  const [effectiveSummary, setEffectiveSummary] = useState<{
    text: string;
    source: string;
    key: string;
  }>();
  const [previewError, setPreviewError] = useState('');
  const previewKey = JSON.stringify({ path, revision, settings: fields });
  const previewReady = effectiveSummary?.key === previewKey && !previewError;
  useEffect(() => {
    if (!revision || blocked) return;
    const abort = new AbortController();
    const timer = setTimeout(() => {
      fetch('/api/workspace/publication-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: previewKey,
        signal: abort.signal,
      })
        .then(async (response) => {
          const data = await response.json();
          if (!response.ok) throw new Error(data.error || '無法預覽摘要');
          if (!abort.signal.aborted) {
            setEffectiveSummary({ ...data.summary, key: previewKey });
            setPreviewError('');
          }
        })
        .catch((cause) => {
          if (!abort.signal.aborted) {
            setEffectiveSummary(undefined);
            setPreviewError(
              cause instanceof Error ? cause.message : '無法預覽摘要'
            );
          }
        });
    }, 200);
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [previewKey, revision, blocked]);
  const [initialized, setInitialized] = useState(false);
  // The public date as stored (often with a time), kept when left unchanged.
  const storedDate = useRef('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const refresh = useCallback(async () => {
    const response = await fetch(
      `/api/workspace/publication?path=${encodeURIComponent(path)}`
    );
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '無法讀取發布狀態');
    setState(result);
    onPublicationState?.({ path, publication: result.publication });
    return result as State;
  }, [path, onPublicationState]);
  useEffect(() => {
    if (!revision) return;
    let current = true;
    refresh()
      .then((result) => {
        if (!current || initialized) return;
        const entry = result.publication ?? result.previousPublication;
        const data = entry?.metadata ?? {};
        storedDate.current = data.date ? String(data.date) : '';
        setFields({
          title: data.title || title,
          description:
            data.description === 'Generated from Org-mode'
              ? ''
              : data.description || description,
          slug: entry?.exportPath.replace(/\.mdx?$/, '') || '',
          date: data.date ? blogCalendarDate(String(data.date)) : '',
          // A first publish starts from the note's own tags.
          tags: !entry
            ? tags
            : Array.isArray(data.tags)
              ? data.tags.join(', ')
              : data.tags || '',
          series: data.series || '',
          seriesOrder: data.seriesOrder == null ? '' : String(data.seriesOrder),
          seriesLabel: data.seriesLabel || '',
        });
        setInitialized(true);
      })
      .catch((err) => {
        if (current) setError(String(err));
      });
    return () => {
      current = false;
    };
  }, [refresh, revision, initialized, title, description, tags]);
  const [deployment, setDeployment] = useState<Deployment | null>(null);
  const [commitNote, setCommitNote] = useState('');
  const pageId = (state.publication ?? state.previousPublication)?.pageId;
  const loadDeployment = useCallback(async () => {
    const response = await fetch(
      `/api/workspace/deploy${pageId ? `?page=${encodeURIComponent(pageId)}` : ''}`
    );
    if (response.status === 404) return null;
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || '無法讀取上線狀態');
    setDeployment(result);
    return result as Deployment;
  }, [pageId]);
  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () =>
      loadDeployment()
        .catch(() => null)
        .then((result) => {
          if (stop) return;
          // Poll while a deploy is running; otherwise refresh occasionally.
          timer = setTimeout(
            tick,
            result?.job?.state === 'running' ? 3000 : 30000
          );
        });
    tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [loadDeployment]);
  const retryDeploy = async () => {
    setError('');
    const response = await fetch('/api/workspace/deploy', { method: 'POST' });
    const result = await response.json();
    if (!response.ok) setError(result.error || '無法重新上線');
    else await loadDeployment();
  };
  const act = async (action: 'publish' | 'unpublish' | 'reinstate') => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch(`/api/workspace/${action}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          path,
          revision,
          publicationRevision:
            action === 'reinstate'
              ? state.previousPublication?.snapshot
              : (state.publication?.snapshot ?? null),
          settings: {
            ...fields,
            date:
              storedDate.current &&
              fields.date === blogCalendarDate(storedDate.current)
                ? storedDate.current
                : fields.date,
            tags: fields.tags
              .split(/[,;]/)
              .map((tag) => tag.trim())
              .filter(Boolean),
            series: fields.series || null,
            seriesOrder:
              fields.seriesOrder === '' ? null : Number(fields.seriesOrder),
            seriesLabel: fields.seriesLabel || null,
          },
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || '發布失敗');
      setCommitNote(
        result.commit?.state === 'committed'
          ? `已提交到工作區 Git（${String(result.commit.commit).slice(0, 7)}）`
          : result.commit?.message || ''
      );
      await refresh();
      await loadDeployment();
      await onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };
  const entry = state.publication ?? state.previousPublication;
  return (
    <details
      className="cms-publication-panel"
      onToggle={(event) => {
        // Attachments can change without a new note revision.
        if (event.currentTarget.open && revision)
          refresh().catch((err) => setError(String(err)));
      }}
    >
      <summary>
        Blog 發布{' '}
        <span>
          {!initialized
            ? '讀取中'
            : [
                deployment?.job?.state === 'running'
                  ? '上線中'
                  : deployment?.page
                    ? PAGE_LABELS[deployment.page]
                    : state.publication
                      ? '已發布'
                      : '未公開',
                state.publication && state.changed
                  ? `筆記有未發布修改${
                      state.changes?.length
                        ? `（${state.changes.map((change) => CHANGE_LABELS[change]).join('、')}）`
                        : ''
                    }`
                  : '',
              ]
                .filter(Boolean)
                .join(' · ')}
        </span>
      </summary>
      <p>
        儲存只更新私人筆記。按「發布」後會自動建置並上線到{' '}
        {deployment?.siteUrl?.replace(/^https?:\/\//, '') ?? '網站'}
        ，約需數分鐘。
      </p>
      {commitNote && <p role="status">{commitNote}</p>}
      {deployment && (
        <section aria-label="網站上線狀態" className="cms-deploy-status">
          <p role="status">
            {deployment.job?.state === 'running'
              ? `上線中：${STAGE_LABELS[deployment.job.stage ?? ''] ?? '處理中'}…`
              : deployment.page
                ? PAGE_LABELS[deployment.page]
                : ''}
            {deployment.page === 'live' && entry && (
              <>
                {' · '}
                <a
                  href={`${deployment.siteUrl}${entry.url}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  開啟線上文章
                </a>
              </>
            )}
            {deployment.live && deployment.job?.state !== 'running' && (
              <>
                {' · 網站最後上線 '}
                {new Date(deployment.live.at).toLocaleString('zh-TW')}
                {deployment.job?.source?.commit && (
                  <>
                    {'，原始碼 '}
                    <code>{deployment.job.source.commit.slice(0, 7)}</code>
                    {deployment.job.source.dirty && '（含未提交的修改）'}
                  </>
                )}
              </>
            )}
          </p>
          {(deployment.job?.state === 'failed' ||
            deployment.job?.state === 'interrupted') && (
            <>
              <p role="alert" className="cms-error">
                {deployment.job.error || '上線中斷，網站仍是先前的版本。'}
              </p>
              {deployment.job.log?.length ? (
                <details>
                  <summary>部署紀錄</summary>
                  <pre>{deployment.job.log.join('\n')}</pre>
                </details>
              ) : null}
              <button type="button" onClick={retryDeploy}>
                重新上線
              </button>
            </>
          )}
        </section>
      )}
      {state.publication && state.changed && state.review && (
        <details className="cms-publication-review">
          <summary>查看未發布的修改</summary>
          <p>公開快照 → 目前筆記；按「發布」才會換成右邊的內容。</p>
          {state.review.markdown && (
            <section aria-label="正文差異">
              <pre className="cms-history-diff">
                {foldDiff(
                  lineDiff(
                    state.review.markdown.before,
                    state.review.markdown.after
                  )
                ).map((line, index) =>
                  line.kind === 'fold' ? (
                    // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
                    <span key={index} className="fold">
                      ⋯ {line.count} 行未變更
                    </span>
                  ) : (
                    // biome-ignore lint/suspicious/noArrayIndexKey: Diff rows have no identity.
                    <span key={index} className={line.kind}>
                      {line.kind === 'added'
                        ? '+ '
                        : line.kind === 'removed'
                          ? '- '
                          : '  '}
                      {line.text}
                    </span>
                  )
                )}
              </pre>
            </section>
          )}
          {state.review.metadata?.length ? (
            <ul aria-label="公開屬性差異">
              {state.review.metadata.map((field) => (
                <li key={field.key}>
                  <code>{field.key}</code>：{JSON.stringify(field.before)} →{' '}
                  {JSON.stringify(field.after)}
                </li>
              ))}
            </ul>
          ) : null}
          {state.review.assets && (
            <ul aria-label="附件差異">
              {state.review.assets.added.map((file) => (
                <li key={`+${file}`}>新增附件 {file}</li>
              ))}
              {state.review.assets.changed.map((file) => (
                <li key={`~${file}`}>更新附件 {file}</li>
              ))}
              {state.review.assets.removed.map((file) => (
                <li key={`-${file}`}>移除附件 {file}</li>
              ))}
            </ul>
          )}
        </details>
      )}
      <section aria-label="人工作品宣告版本">
        <strong>Not By AI 寫作宣告</strong>
        <p>
          私人工作版本：{notByAi === true ? '已由作者確認' : '未啟用'}。
          {blocked && ' 尚有未儲存或待處理的變更。'}
        </p>
        <p>
          目前公開快照：
          {!initialized
            ? '讀取中'
            : state.publication
              ? state.publication.metadata.notByAi !== false
                ? '含人工作品宣告'
                : '未啟用宣告'
              : '尚未發布'}
          。只在發布時更新。
        </p>
      </section>
      <section aria-label="實際對外摘要" className="cms-effective-summary">
        <strong>實際對外摘要</strong>
        <button type="button" onClick={onEditSummary}>
          編輯對外摘要
        </button>
        {blocked ? (
          <p>儲存完成後更新預覽。</p>
        ) : previewReady && effectiveSummary ? (
          <>
            <p>
              來源：{effectiveSummary.source} · 用於
              RSS、文章列表與網頁描述，正文不顯示。
            </p>
            <p>{effectiveSummary.text || '（沒有摘要）'}</p>
            {effectiveSummary.source === 'AI 摘要' && (
              <p>
                下方「文章描述」目前不會被採用。清空 AI
                摘要後才會依摘要優先序回退。
              </p>
            )}
          </>
        ) : (
          <p role="status">{previewError || '讀取摘要預覽中…'}</p>
        )}
      </section>
      {onAnnotationsChange && (
        <AnnotationPublicationReview
          values={annotations}
          markdown={markdown}
          published={state.publication?.metadata.publicAnnotations}
          disabled={annotationDisabled || busy}
          onChange={onAnnotationsChange}
        />
      )}
      {summaryReviewRequired && (
        <section aria-label="檢查摘要來源">
          <p>
            摘要來源未知或正文已變更。請檢查並確認沿用，或到摘要區重新產生。
          </p>
          <button type="button" disabled={blocked} onClick={onReviewSummary}>
            已檢查，沿用這份摘要
          </button>
        </section>
      )}
      {state.publication && (
        <p>
          <a
            href={`/preview/publication?page=${encodeURIComponent(state.publication.pageId)}&snapshot=${state.publication.snapshot}`}
            target="_blank"
            rel="noreferrer"
          >
            預覽固定公開快照
          </a>
        </p>
      )}
      {!state.publication && state.previousPublication && (
        <section aria-label="先前的公開版本">
          <p>
            已從網站撤下。先前的公開版本：
            <code>{state.previousPublication.snapshot.slice(0, 10)}</code> ·{' '}
            {new Date(state.previousPublication.publishedAt).toLocaleString(
              'zh-TW'
            )}{' '}
            ·{' '}
            <a
              href={`/preview/publication?page=${encodeURIComponent(state.previousPublication.pageId)}&snapshot=${state.previousPublication.snapshot}`}
              target="_blank"
              rel="noreferrer"
            >
              預覽這個版本
            </a>
          </p>
          {canPublish && (
            <>
              <p>
                恢復後會原封不動放回這個版本並重新上線，不含之後的筆記修改。
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={() => act('reinstate')}
              >
                恢復先前的公開版本
              </button>
            </>
          )}
        </section>
      )}
      {state.publication && (
        <p>
          目前版本：<code>{state.publication.snapshot.slice(0, 10)}</code> ·{' '}
          {new Date(state.publication.publishedAt).toLocaleString('zh-TW')}
        </p>
      )}
      {entry && (
        <p>
          固定網址：<code>{entry.url}</code>
        </p>
      )}
      {!canPublish && (
        <p>
          此頁已移出 Blog 工作區，既有公開版本保持不變。移回 Blog
          後可更新，或在此撤下。
        </p>
      )}
      {blocked && canPublish && <p>先儲存並修復筆記內容，再發布。</p>}
      {error && (
        <p role="alert" className="cms-error">
          {error}
        </p>
      )}
      <fieldset disabled={busy || !initialized} className="cms-form">
        {canPublish && (
          <details className="cms-publication-settings">
            <summary>發布設定（標題、日期、標籤、系列）</summary>
            {state.series && (
              <p className="cms-publication-series">
                系列「{state.series.title}」第 {state.series.seriesOrder} 篇
                <small>順序跟著頁面樹裡系列頁底下的排列</small>
              </p>
            )}
            {(
              [
                'title',
                'description',
                'slug',
                'date',
                'tags',
                'series',
                'seriesOrder',
                'seriesLabel',
              ] as const
            )
              .filter(
                (field) =>
                  !state.series ||
                  (field !== 'series' && field !== 'seriesOrder')
              )
              .map((field) => (
                <label key={field}>
                  <span>
                    {
                      {
                        title: '公開標題',
                        description: '文章描述（備用摘要）',
                        slug: 'Blog 網址',
                        date: '發表日期（空白＝發布當下）',
                        tags: 'Blog 標籤',
                        series: '系列 ID',
                        seriesOrder: '系列順序',
                        seriesLabel: '系列短標題',
                      }[field]
                    }
                  </span>
                  <input
                    aria-label={`Blog ${field}`}
                    type={
                      field === 'date'
                        ? 'date'
                        : field === 'seriesOrder'
                          ? 'number'
                          : 'text'
                    }
                    min={field === 'seriesOrder' ? 0 : undefined}
                    disabled={field === 'slug' && Boolean(entry)}
                    value={fields[field]}
                    onChange={(event) =>
                      setFields((current) => ({
                        ...current,
                        [field]: event.target.value,
                      }))
                    }
                  />
                </label>
              ))}
          </details>
        )}
        <div className="cms-publication-actions">
          {canPublish && (
            <button
              type="button"
              disabled={blocked || summaryReviewRequired || !previewReady}
              onClick={() => act('publish')}
            >
              {busy ? '發布中…' : state.publication ? '發布更新' : '發布到網站'}
            </button>
          )}
          {state.publication && (
            <button type="button" onClick={() => act('unpublish')}>
              從網站撤下
            </button>
          )}
        </div>
      </fieldset>
    </details>
  );
}
