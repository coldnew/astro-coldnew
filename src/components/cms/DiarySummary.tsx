import { Sparkles } from 'lucide-react';
import { useState } from 'react';
import {
  type DiarySummary,
  diaryWords,
  diaryWordsHash,
} from '../../lib/diary-summary';
import type { PostDetail } from './frontmatter-form';
import { fetchJson } from './request-utils';

type Preview = DiarySummary & { summaryRevision: string };

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/**
 * 整理這一天: the private model's short entry above the day's own timeline.
 * A failure (offline, no model) is one line; the diary around it keeps working.
 */
export function DiarySummaryCard({
  post,
  markdown,
  onSaved,
}: {
  post: Pick<PostDetail, 'workspaceId' | 'path' | 'revision'> & {
    frontmatter?: Record<string, unknown>;
  };
  markdown: string;
  onSaved: (post: PostDetail) => void;
}) {
  const [preview, setPreview] = useState<Preview>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  // A different day starts clean (no remount key: see CmsApp).
  const [shownFor, setShownFor] = useState(post.path);
  if (shownFor !== post.path) {
    setShownFor(post.path);
    setPreview(undefined);
    setBusy(false);
    setError('');
  }
  if (!diaryWords(markdown)) return null;
  const saved = text(post.frontmatter?.summary);
  const stale =
    saved &&
    text(post.frontmatter?.summaryRevision) !== diaryWordsHash(markdown);
  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (failure) {
      setError(
        `暫時無法使用：${navigator.onLine ? (failure as Error).message.replace(/^\d{3}: /, '') : '沒有網路'}`
      );
    } finally {
      setBusy(false);
    }
  };
  const summarize = () =>
    run(async () => {
      setPreview(
        await fetchJson<Preview>('/api/workspace/daily/summarize', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: post.workspaceId,
            path: post.path,
            revision: post.revision,
          }),
        })
      );
    });
  const save = () =>
    run(async () => {
      const { post: next } = await fetchJson<{ post: PostDetail }>(
        '/api/workspace/daily/summary',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            workspaceId: post.workspaceId,
            path: post.path,
            ...preview,
          }),
        }
      );
      setPreview(undefined);
      onSaved(next);
    });
  const shown = preview ?? {
    summary: saved,
    title: text(post.frontmatter?.summaryTitle),
    quote: text(post.frontmatter?.summaryQuote),
    followUp: text(post.frontmatter?.followUp),
  };
  return (
    <section
      className={preview ? 'diary-summary preview' : 'diary-summary'}
      aria-label="整理"
    >
      {shown.summary ? (
        <>
          {shown.title && <h3>{shown.title}</h3>}
          {shown.quote && <blockquote>{shown.quote}</blockquote>}
          <p>{shown.summary}</p>
          {shown.followUp && (
            <p className="diary-summary-ask">{shown.followUp}</p>
          )}
          <div className="diary-summary-actions">
            {preview ? (
              <>
                <button type="button" disabled={busy} onClick={save}>
                  保存
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setPreview(undefined)}
                >
                  捨棄
                </button>
              </>
            ) : (
              stale && (
                <>
                  <span>有新內容</span>
                  <button type="button" disabled={busy} onClick={summarize}>
                    {busy ? '整理中…' : '重新整理'}
                  </button>
                </>
              )
            )}
          </div>
        </>
      ) : (
        <button
          type="button"
          className="diary-summary-start"
          disabled={busy}
          onClick={summarize}
        >
          <Sparkles size={16} aria-hidden="true" />
          {busy ? '整理中…' : '整理這一天'}
        </button>
      )}
      {error && <p role="status">{error}</p>}
    </section>
  );
}
