import { useCallback, useEffect, useRef, useState } from 'react';
import { XPostCard } from '../XPostCard';
import { xPostMediaUrls } from './page-context';
import { aiRequest } from './ServerSettings';
import { normalizeXPostUrl, type XPostSnapshot } from './x-post-model';
export function TwitterImporter({
  version,
  initialUrl = '',
  autoFetch = false,
  acceptLabel = '插入 X 貼文卡片',
  ready,
  locked,
  onAccept,
}: {
  version: string;
  initialUrl?: string;
  autoFetch?: boolean;
  acceptLabel?: string;
  ready: boolean;
  locked: boolean;
  onAccept: (post: XPostSnapshot, summary: string, version: string) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [summarize, setSummarize] = useState(ready);
  // Posts not in Traditional Chinese get a translation; the original stays.
  const [translate, setTranslate] = useState(ready);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<{
    post: XPostSnapshot;
    summary: string;
    summaryError: string;
    translationError?: string;
  }>();
  const [original, setOriginal] = useState('');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);
  const automatic = useRef(false);
  const requestPost = useCallback(
    async (includeSummary: boolean, includeTranslation = translate) => {
      if (locked) return;
      try {
        normalizeXPostUrl(url);
      } catch (error) {
        setError((error as Error).message);
        return;
      }
      setBusy(true);
      setError('');
      setResult(undefined);
      setOriginal(version);
      const abort = new AbortController();
      controller.current = abort;
      try {
        const data = await aiRequest<{
          post: XPostSnapshot;
          summary: string;
          summaryError: string;
          translationError?: string;
        }>(
          'ai/twitter',
          {
            url,
            summarize: includeSummary,
            translate: includeTranslation && ready,
          },
          abort.signal
        );
        if (!abort.signal.aborted) setResult(data);
      } catch (error) {
        if (!abort.signal.aborted) setError((error as Error).message);
      } finally {
        if (!abort.signal.aborted) setBusy(false);
      }
    },
    [url, version, locked, translate, ready]
  );
  useEffect(() => {
    if (autoFetch && initialUrl && !automatic.current) {
      automatic.current = true;
      void requestPost(false);
    }
  }, [autoFetch, initialUrl, requestPost]);
  return (
    <div className="notes-twitter-importer">
      <p>
        擷取公開貼文原文並建立卡片。原文與 AI 整理會分開保存，接受後才加入筆記。
      </p>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          void requestPost(summarize);
        }}
      >
        <fieldset disabled={busy || locked}>
          <label>
            X／Twitter 貼文網址
            <input
              aria-label="X／Twitter 貼文網址"
              type="url"
              required
              placeholder="https://x.com/user/status/123…"
              value={url}
              onChange={(event) => {
                setUrl(event.target.value);
                setResult(undefined);
              }}
            />
          </label>
          <label className="notes-twitter-summary">
            <input
              type="checkbox"
              checked={summarize}
              disabled={!ready}
              onChange={(event) => setSummarize(event.target.checked)}
            />
            同時請 AI 整理重點{!ready && '（需先啟用 AI）'}
          </label>
          <label className="notes-twitter-summary">
            <input
              type="checkbox"
              checked={translate && ready}
              disabled={!ready}
              onChange={(event) => setTranslate(event.target.checked)}
            />
            翻譯成繁體中文（保留原文）{!ready && '（需先啟用 AI）'}
          </label>
          <button type="submit">{busy ? '擷取貼文中…' : '擷取貼文'}</button>
        </fieldset>
      </form>
      {busy && (
        <button
          type="button"
          onClick={() => {
            controller.current?.abort();
            setBusy(false);
            setError('已取消擷取');
          }}
        >
          取消擷取
        </button>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="notes-twitter-preview">
          <XPostCard {...result.post} {...xPostMediaUrls(result.post)} />
          {result.translationError && (
            <p role="alert">{result.translationError}</p>
          )}
          {result.summaryError && <p role="alert">{result.summaryError}</p>}
          <label>
            AI 整理（可編輯）
            <textarea
              aria-label="貼文 AI 整理"
              rows={4}
              value={result.summary}
              onChange={(event) =>
                setResult({ ...result, summary: event.target.value })
              }
            />
          </label>
          {(original !== version || locked) && (
            <p role="alert">筆記已變更，請重新擷取後再插入。</p>
          )}
          <button
            type="button"
            disabled={original !== version || locked}
            onClick={() => onAccept(result.post, result.summary, original)}
          >
            {acceptLabel}
          </button>
        </div>
      )}
    </div>
  );
}
