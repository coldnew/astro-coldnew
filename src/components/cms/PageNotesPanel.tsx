import { useEffect, useRef, useState } from 'react';
import { uniqueId } from './browser-utils';
import { aiRequest } from './ServerSettings';

type Props = {
  path?: string;
  revision?: string;
  markdown: string;
  blocked: boolean;
  disabled: boolean;
  annotations: unknown[];
  aiSummary: string;
  onAnnotationsChange: (value: unknown[]) => void;
  onSummaryChange: (value: string) => void;
  onOpenSettings: () => void;
};
export function PageNotesPanel(props: Props) {
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing the source invalidates the pending proposal.
  useEffect(() => {
    setDraft('');
    abort.current?.abort();
    return () => abort.current?.abort();
  }, [props.path, props.markdown]);
  function update(index: number, patch: Record<string, unknown>) {
    props.onAnnotationsChange(
      props.annotations.map((entry, i) =>
        i === index ? { ...(entry as object), ...patch } : entry
      )
    );
  }
  return (
    <details className="cms-metadata cms-page-notes">
      <summary>個人批注與 AI 摘要</summary>
      <fieldset disabled={props.disabled}>
        <p>批注預設私人。勾選導出的項目會在更新公開版本後，顯示於文章末尾。</p>
        {props.annotations.map((entry, index) => {
          if (
            !entry ||
            typeof entry !== 'object' ||
            !('text' in entry) ||
            typeof entry.text !== 'string'
          )
            return null;
          const note = entry as { id?: string; text: string; export?: boolean };
          return (
            <div key={note.id ?? index}>
              <label>
                批注 {index + 1}
                <textarea
                  aria-label={`批注 ${index + 1}`}
                  value={note.text}
                  onChange={(e) => update(index, { text: e.target.value })}
                />
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={note.export === true}
                  onChange={(e) => update(index, { export: e.target.checked })}
                />
                導出到靜態文章
              </label>
              <button
                type="button"
                onClick={() =>
                  props.onAnnotationsChange(
                    props.annotations.filter((_, i) => i !== index)
                  )
                }
              >
                刪除批注 {index + 1}
              </button>
            </div>
          );
        })}
        <button
          type="button"
          onClick={() =>
            props.onAnnotationsChange([
              ...props.annotations,
              {
                id: uniqueId(),
                text: '',
                export: false,
                createdAt: new Date().toISOString(),
              },
            ])
          }
        >
          新增批注
        </button>
        <label>
          AI 摘要
          <textarea
            aria-label="AI 摘要"
            value={props.aiSummary}
            onChange={(e) => props.onSummaryChange(e.target.value)}
          />
        </label>
        <p>
          接受的摘要優先用於
          RSS、文章列表與網頁描述，不顯示在文章正文。修改正文後請重新檢查摘要；需更新公開版本才會對外生效。
        </p>
        <button
          type="button"
          disabled={props.blocked || busy || !props.path}
          onClick={async () => {
            const controller = new AbortController();
            abort.current = controller;
            setBusy(true);
            setError('');
            setDraft('');
            try {
              const result = await aiRequest<{ text: string }>(
                'ai/summary',
                { path: props.path, revision: props.revision },
                controller.signal
              );
              if (!controller.signal.aborted) setDraft(result.text);
            } catch (cause) {
              if (!controller.signal.aborted)
                setError(
                  cause instanceof Error ? cause.message : '無法產生摘要'
                );
            } finally {
              if (abort.current === controller) setBusy(false);
            }
          }}
        >
          {busy ? '產生中…' : '產生 AI 摘要'}
        </button>
        {props.blocked && <p>請先儲存文章並排除衝突，再產生摘要。</p>}
        {busy && (
          <button type="button" onClick={() => abort.current?.abort()}>
            停止
          </button>
        )}
        {error && (
          <p role="alert">
            {error}{' '}
            <button type="button" onClick={props.onOpenSettings}>
              AI 設定
            </button>
          </p>
        )}
        {draft && (
          <div>
            <label>
              摘要提案
              <textarea
                aria-label="摘要提案"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                props.onSummaryChange(draft.trim());
                setDraft('');
              }}
            >
              接受摘要
            </button>
            <button type="button" onClick={() => setDraft('')}>
              捨棄提案
            </button>
          </div>
        )}
      </fieldset>
    </details>
  );
}
