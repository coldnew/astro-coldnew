import { useEffect, useRef, useState } from 'react';
import { summaryFreshness } from '../../lib/page-notes.mjs';
import { uniqueId } from './browser-utils';
import { AiRequestError, aiRequest } from './ServerSettings';
import { useSummaryDraft } from './summary-drafts';

type Props = {
  activeTab: 'annotations' | 'summary';
  onTabChange: (tab: 'annotations' | 'summary') => void;
  pageId: string;
  workspaceId: string;
  path?: string;
  revision?: string;
  markdown: string;
  blocked: boolean;
  disabled: boolean;
  annotations: unknown[];
  aiSummary: string;
  summarySource?: unknown;
  onAnnotationsChange: (value: unknown[]) => void;
  onSummaryChange: (value: string, kind?: string) => void;
  onOpenSettings: () => void;
};
export function PageNotesPanel(props: Props) {
  const proposal = useSummaryDraft(
    props.pageId,
    props.workspaceId,
    props.markdown
  );
  const { text: draft, replacement } = proposal;
  const setDraft = proposal.setText;
  const setReplacement = proposal.setReplacement;
  const [notice, setNotice] = useState('');
  const [settingsError, setSettingsError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const abort = useRef<AbortController | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: changing the source invalidates the pending proposal.
  useEffect(() => {
    abort.current?.abort();
    if (abort.current)
      setNotice('正文或頁面已變更，已停止產生；提案保留供檢查。');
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
    <section className="cms-page-notes" aria-label="個人批注與 AI 摘要">
      <div role="tablist" aria-label="文件輔助內容">
        {(['annotations', 'summary'] as const).map((tab) => (
          <button
            type="button"
            key={tab}
            role="tab"
            data-insights-tab={tab}
            id={`insights-tab-${tab}`}
            aria-controls={`insights-content-${tab}`}
            aria-selected={props.activeTab === tab}
            onClick={() => props.onTabChange(tab)}
            onKeyDown={(event) => {
              if (
                ['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)
              ) {
                event.preventDefault();
                const next =
                  event.key === 'Home'
                    ? 'annotations'
                    : event.key === 'End'
                      ? 'summary'
                      : tab === 'summary'
                        ? 'annotations'
                        : 'summary';
                props.onTabChange(next);
                document.getElementById(`insights-tab-${next}`)?.focus();
              }
            }}
          >
            {tab === 'annotations' ? '個人批注' : '對外摘要'}
          </button>
        ))}
      </div>
      <fieldset disabled={props.disabled}>
        <section
          role="tabpanel"
          id="insights-content-annotations"
          aria-labelledby="insights-tab-annotations"
          hidden={props.activeTab !== 'annotations'}
        >
          <p>
            批注預設私人。勾選導出的項目會在更新公開版本後，顯示於文章末尾。
          </p>
          {props.annotations.map((entry, index) => {
            if (
              !entry ||
              typeof entry !== 'object' ||
              !('text' in entry) ||
              typeof entry.text !== 'string'
            )
              return null;
            const note = entry as {
              id?: string;
              text: string;
              export?: boolean;
            };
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
                    onChange={(e) =>
                      update(index, { export: e.target.checked })
                    }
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
        </section>
        <section
          role="tabpanel"
          id="insights-content-summary"
          aria-labelledby="insights-tab-summary"
          hidden={props.activeTab !== 'summary'}
        >
          {props.aiSummary.trim() && (
            <p role="status">
              {summaryFreshness(
                props.markdown,
                props.aiSummary,
                props.summarySource
              ) === 'current'
                ? '摘要已對照目前正文'
                : summaryFreshness(
                      props.markdown,
                      props.aiSummary,
                      props.summarySource
                    ) === 'stale'
                  ? '正文已變更，摘要可能過期，發布前請檢查。'
                  : '摘要來源未知，發布前請檢查。'}
            </p>
          )}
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
            disabled={props.blocked || busy || !props.path || !proposal.ready}
            onClick={async () => {
              const controller = new AbortController();
              abort.current = controller;
              setBusy(true);
              setError('');
              setNotice('');
              setReplacement('');
              setSettingsError(false);
              try {
                const result = await aiRequest<{ text: string }>(
                  'ai/summary',
                  { path: props.path, revision: props.revision },
                  controller.signal
                );
                if (!controller.signal.aborted) {
                  proposal.generated(result.text);
                }
              } catch (cause) {
                if (!controller.signal.aborted) {
                  const configuration =
                    cause instanceof AiRequestError &&
                    [
                      'disabled',
                      'missing_model',
                      'missing_api_key',
                      'auth_failed',
                      'invalid_endpoint',
                    ].includes(cause.code ?? '');
                  setSettingsError(configuration);
                  setError(
                    cause instanceof TypeError
                      ? '無法連線到筆記伺服器，請確認服務與網路後再試。原提案已保留。'
                      : cause instanceof Error
                        ? cause.message
                        : '無法產生摘要，原提案已保留。'
                  );
                }
              } finally {
                if (abort.current === controller) {
                  setBusy(false);
                  abort.current = null;
                }
              }
            }}
          >
            {busy ? '產生中…' : '產生 AI 摘要'}
          </button>
          {props.blocked && <p>請先儲存文章並排除衝突，再產生摘要。</p>}
          {busy && (
            <button
              type="button"
              onClick={() => {
                abort.current?.abort();
                setNotice('已停止，原提案與已接受摘要未變。');
              }}
            >
              停止
            </button>
          )}
          {error && (
            <p role="alert">
              {error}{' '}
              {settingsError && (
                <button type="button" onClick={props.onOpenSettings}>
                  AI 設定
                </button>
              )}
              {!settingsError && <span> 可使用「產生 AI 摘要」重試。</span>}
            </p>
          )}
          {notice && <p role="status">{notice}</p>}
          {proposal.recovered && (
            <p role="status">已還原此裝置的摘要提案，尚未寫入文章。</p>
          )}
          {proposal.storageError && (
            <p role="alert">提案無法暫存在此裝置，請保留本頁或先複製文字。</p>
          )}
          {proposal.offer && (
            <section aria-label="還原摘要提案">
              <p>這個裝置有另一個會話留下的提案。</p>
              <button type="button" onClick={proposal.restore}>
                還原提案
              </button>
              <button type="button" onClick={proposal.dismissOffer}>
                暫不還原
              </button>
            </section>
          )}
          {proposal.stale && (
            <p role="alert">
              這份提案的正文來源已變更，只供檢視；請重新產生摘要。
            </p>
          )}
          {replacement && (
            <section aria-label="新摘要提案">
              <p>原提案仍保留。要改用這次的新結果嗎？</p>
              <p>{replacement}</p>
              <button
                type="button"
                onClick={() => {
                  proposal.adoptReplacement();
                }}
              >
                以新結果取代提案
              </button>
              <button type="button" onClick={() => setReplacement('')}>
                保留原提案
              </button>
            </section>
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
                disabled={proposal.stale || busy}
                onClick={() => {
                  props.onSummaryChange(draft.trim(), 'ai');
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
        </section>
      </fieldset>
    </section>
  );
}
