import { useEffect, useRef, useState } from 'react';
import { summaryFreshness } from '../../lib/page-notes.mjs';
import { needsAiSettings } from './ai-status';
import { AiRequestError, aiRequest } from './ServerSettings';
import { useSummaryDraft } from './summary-drafts';

type Props = {
  pageId: string;
  workspaceId: string;
  path?: string;
  revision?: string;
  markdown: string;
  blocked: boolean;
  disabled: boolean;
  aiSummary: string;
  /** The post has its own description or excerpt, which wins over this. */
  ownSummary?: boolean;
  summarySource?: unknown;
  onSummaryChange: (value: string, kind?: string) => void;
  onRestoreSummary: (value: string, source: unknown) => void;
  onOpenSettings: () => void;
};
export function PublicSummaryPanel(props: Props) {
  const proposal = useSummaryDraft(
    props.pageId,
    props.workspaceId,
    props.markdown
  );
  const { text: draft, replacement } = proposal;
  const setDraft = proposal.setText;
  const setReplacement = proposal.setReplacement;
  const [summaryUndo, setSummaryUndo] = useState<{
    text: string;
    source: unknown;
    after: string;
  }>();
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
  return (
    <section className="cms-page-notes" aria-label="對外摘要">
      <div role="tablist" aria-label="對外摘要">
        <button
          type="button"
          role="tab"
          id="insights-tab-summary"
          aria-controls="insights-content-summary"
          aria-selected="true"
        >
          對外摘要
        </button>
      </div>
      <fieldset disabled={props.disabled}>
        <section
          role="tabpanel"
          id="insights-content-summary"
          aria-labelledby="insights-tab-summary"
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
            沒有自己寫的描述（description）時，接受的摘要會用於
            RSS、文章列表、網頁描述與文章開頭，並一律標示「AI
            摘要」。修改正文後請重新檢查摘要；需更新公開版本才會對外生效。
          </p>
          {props.ownSummary && props.aiSummary.trim() && (
            <p role="note">
              這篇已有自己寫的描述，對外會用它，不會用 AI 摘要。
            </p>
          )}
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
                    needsAiSettings(cause.code);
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
          {proposal.recovered && (draft || replacement) && (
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
          {summaryUndo && props.aiSummary === summaryUndo.after && (
            <button
              type="button"
              onClick={() => {
                props.onRestoreSummary(summaryUndo.text, summaryUndo.source);
                setSummaryUndo(undefined);
              }}
            >
              復原接受摘要
            </button>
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
                  setSummaryUndo({
                    text: props.aiSummary,
                    source: props.summarySource,
                    after: draft.trim(),
                  });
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
