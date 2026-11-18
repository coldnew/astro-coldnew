import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { referenceContext } from '../../lib/ai-reference-context.mjs';
import {
  type AiNoteOption,
  type AiReference,
  AiReferences,
} from './AiReferences';
import type { AiTarget } from './ai-scope';
import {
  type AiPublicSettings,
  type AiStatus,
  describeAiStatus,
  isProviderFailure,
} from './ai-status';
import { uniqueId } from './browser-utils';
import { AiRequestError, aiRequest } from './ServerSettings';
import { TwitterImporter } from './TwitterImporter';
import { findXPostUrl, type XPostSnapshot } from './x-post-model';

export { aiTextToMdx } from './ai-text';

const shortcuts = [
  ['tidy', '整理文字', '整理用字與段落，保留原意與技術細節。'],
  ['summary', '摘要重點', '摘要重點，保留重要技術資訊。'],
  ['shorten', '精簡內容', '精簡內容，保留核心資訊與原意。'],
  ['continue', '接續撰寫', '依照上下文撰寫接續的段落。'],
  ['translate', '翻譯', '翻譯成繁體中文，保留技術名詞與原意。'],
] as const;
type Message = { id: string; role: 'user' | 'assistant'; content: string };
export function AiAssistant({
  context,
  onApply,
  onClose,
  onSettings,
  onPublicSummary,
  onOpenDrawer,
  documentVersion = context,
  scopeLabel = '目前筆記正文',
  canReplace = false,
  locked = false,
  scoped = false,
  onImportPost,
  selectedPostUrl,
  canConvertPost = false,
  target,
  notes = [],
  workspaceId = 'personal',
  tools,
}: {
  context: string;
  notes?: AiNoteOption[];
  workspaceId?: string;
  target?: AiTarget;
  selectedPostUrl?: string;
  canConvertPost?: boolean;
  onImportPost?: (
    post: XPostSnapshot,
    summary: string,
    version: string,
    convert?: boolean
  ) => void;
  documentVersion?: string;
  scopeLabel?: string;
  canReplace?: boolean;
  locked?: boolean;
  scoped?: boolean;
  onApply: (
    text: string,
    original: string,
    mode?: 'append' | 'replace'
  ) => void;
  onClose: () => void;
  onSettings: () => void;
  onPublicSummary?: () => void;
  onOpenDrawer?: (selectionText: string) => void;
  tools?: React.ReactNode;
}) {
  const [action, setAction] = useState<'writing' | 'twitter'>(
    selectedPostUrl ? 'twitter' : 'writing'
  );
  const [history, setHistory] = useState<Message[]>([]);
  const [instruction, setInstruction] = useState('');
  const [result, setResult] = useState('');
  const [original, setOriginal] = useState('');
  const [sentContext, setSentContext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [aiStatus, setAiStatus] = useState<AiStatus>();
  const ready = aiStatus?.ready;
  const [sources, setSources] = useState<AiReference[]>([]);
  const [referencePicker, setReferencePicker] = useState(false);
  const [referenceQuery, setReferenceQuery] = useState('');
  const [referenceLoading, setReferenceLoading] = useState(false);
  const [referenceSession, setReferenceSession] = useState(0);
  const combinedContext = referenceContext(context, sources);
  const abort = useRef<AbortController | null>(null);
  const run = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number }>();
  useEffect(() => {
    if (!target?.anchor) return;
    const element = document.querySelector<HTMLElement>(
      `[data-yoopta-block-id="${CSS.escape(target.blockId)}"]`
    );
    const update = (event?: Event) => {
      if (
        event?.target instanceof Element &&
        event.target.closest('.notes-ai-panel')
      )
        return;
      const rect = element?.getBoundingClientRect();
      const anchor = target.anchor;
      if (!anchor) return;
      const width = Math.min(440, window.innerWidth - 24);
      const height = Math.min(640, window.innerHeight - 96);
      setPosition({
        left: Math.max(
          12,
          Math.min(anchor.left, window.innerWidth - width - 12)
        ),
        top: Math.max(
          64,
          Math.min(
            anchor.bottom + (rect ? rect.top - anchor.blockTop : 0) + 8,
            window.innerHeight - height - 16
          )
        ),
      });
    };
    update();
    element?.setAttribute('data-ai-target', 'true');
    window.addEventListener('resize', update);
    window.addEventListener('scroll', update, true);
    return () => {
      element?.removeAttribute('data-ai-target');
      window.removeEventListener('resize', update);
      window.removeEventListener('scroll', update, true);
    };
  }, [target]);
  const statusRequest = useRef<AbortController | null>(null);
  const loadStatus = useCallback(() => {
    statusRequest.current?.abort();
    const controller = new AbortController();
    statusRequest.current = controller;
    aiRequest<AiPublicSettings>('settings', undefined, controller.signal)
      .then((settings) => {
        if (!controller.signal.aborted) setAiStatus(describeAiStatus(settings));
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
  }, []);
  useEffect(() => {
    loadStatus();
    return () => {
      statusRequest.current?.abort();
      run.current++;
      abort.current?.abort();
    };
  }, [loadStatus]);
  useEffect(() => {
    if (ready) input.current?.focus();
  }, [ready]);
  const sourceChanged = Boolean(history.length && original !== documentVersion);
  const stale = Boolean(result && (sourceChanged || locked));
  const historyFull =
    history.length >= 20 ||
    history.reduce((n, m) => n + m.content.length, 0) +
      combinedContext.length +
      instruction.length >
      116000;
  const restart = () => {
    run.current++;
    abort.current?.abort();
    setBusy(false);
    setHistory([]);
    setResult('');
    setError('');
    setInstruction('');
    setSources([]);
    setReferencePicker(false);
    setReferenceLoading(false);
    setReferenceSession((value) => value + 1);
    input.current?.focus();
  };
  const generate = async () => {
    if (
      busy ||
      locked ||
      sourceChanged ||
      !ready ||
      referenceLoading ||
      combinedContext.length > 80000 ||
      historyFull
    )
      return;
    const prompt = instruction.trim() || '摘要重點，保留重要技術資訊。';
    const source = history.length ? sentContext : context;
    const version = history.length ? original : documentVersion;
    const previous = history.map((message, index) =>
      index === history.length - 1 && result
        ? { ...message, content: result }
        : message
    );
    const id = ++run.current;
    const controller = new AbortController();
    abort.current?.abort();
    abort.current = controller;
    setBusy(true);
    setError('');
    setOriginal(version);
    setSentContext(source);
    try {
      const data = await aiRequest<{ text: string }>(
        'ai',
        {
          instruction: prompt,
          context: source,
          history: previous.map(({ role, content }) => ({ role, content })),
          sources: sources.map(({ id, path, revision }) => ({
            id,
            path,
            revision,
          })),
        },
        controller.signal
      );
      if (id !== run.current || controller.signal.aborted) return;
      setHistory([
        ...previous,
        { id: uniqueId(), role: 'user', content: prompt },
        { id: uniqueId(), role: 'assistant', content: data.text },
      ]);
      setResult(data.text);
      setInstruction('');
      if (aiStatus?.tone !== 'ok') loadStatus();
      requestAnimationFrame(() =>
        resultRef.current?.scrollIntoView({
          block: 'nearest',
          behavior: 'smooth',
        })
      );
    } catch (error) {
      if (id === run.current && !controller.signal.aborted) {
        setError(error instanceof Error ? error.message : String(error));
        if (
          error instanceof AiRequestError &&
          (isProviderFailure(error.code) || error.status === 409)
        )
          loadStatus();
      }
    } finally {
      if (id === run.current) setBusy(false);
    }
  };
  const content = (
    <section
      className="notes-ai-panel cms-workspace-surface"
      data-drawer="true"
      data-mode={action}
      data-scoped={scoped ? 'true' : undefined}
      data-inline={position ? 'true' : undefined}
      style={
        position
          ? ({
              '--ai-left': `${position.left}px`,
              '--ai-top': `${position.top}px`,
            } as React.CSSProperties)
          : undefined
      }
      aria-label="AI 助手"
    >
      {tools}
      <header>
        <strong>✦ AI 助手</strong>
        <div className="notes-ai-header-actions">
          {history.length > 0 && (
            <button type="button" onClick={restart}>
              重新開始
            </button>
          )}
          <button type="button" aria-label="關閉 AI 助手" onClick={onClose}>
            ✕
          </button>
        </div>
      </header>
      <details className="notes-ai-context">
        <summary>
          <span className="notes-ai-context-chip">{scopeLabel}</span>{' '}
          {combinedContext.length.toLocaleString()} 字
          {sources.length > 0 ? ` · 另含 ${sources.length} 篇引用` : ''}
        </summary>
        <p>只傳送這份內容、明確加入的參考筆記與本次對話至模型服務。</p>
        <pre>{history.length ? sentContext : context}</pre>
      </details>
      {onPublicSummary && (
        <div className="notes-ai-public-summary">
          <button type="button" onClick={onPublicSummary}>
            對外摘要（RSS／列表）
          </button>
          <p>
            下方「摘要重點」產生正文寫作草稿；對外摘要另外保存，不插入正文。
          </p>
        </div>
      )}
      <div className="notes-ai-modes" role="group" aria-label="助手模式">
        <button
          type="button"
          aria-pressed={action === 'writing'}
          onClick={() => setAction('writing')}
        >
          對話與寫作
        </button>
        {onImportPost && (
          <button
            type="button"
            aria-pressed={action === 'twitter'}
            onClick={() => setAction('twitter')}
          >
            X／Twitter 貼文卡
          </button>
        )}
        {onOpenDrawer && (
          <button type="button" onClick={() => onOpenDrawer(context)}>
            在 Agent 側欄開啟
          </button>
        )}
      </div>
      {action === 'twitter' && onImportPost ? (
        <TwitterImporter
          version={documentVersion}
          initialUrl={selectedPostUrl || findXPostUrl(context)}
          autoFetch={Boolean(selectedPostUrl)}
          acceptLabel={canConvertPost ? '以卡片取代選取連結' : undefined}
          ready={Boolean(ready)}
          locked={locked}
          onAccept={(post, summary, version) =>
            onImportPost(post, summary, version, canConvertPost)
          }
        />
      ) : (
        <>
          {aiStatus && aiStatus.tone !== 'ok' && (
            <p
              role="status"
              className="notes-ai-connection"
              data-tone={aiStatus.tone}
            >
              <strong>{aiStatus.label}</strong> {aiStatus.detail}{' '}
              {(aiStatus.needsSettings || aiStatus.tone === 'pending') && (
                <button type="button" onClick={onSettings}>
                  {aiStatus.needsSettings ? '開啟伺服器設定' : '測試連線'}
                </button>
              )}
            </p>
          )}
          <div className="notes-ai-body">
            <AiReferences
              key={referenceSession}
              notes={notes}
              workspaceId={workspaceId}
              sources={sources}
              onChange={setSources}
              frozen={busy || locked || history.length > 0}
              open={referencePicker}
              query={referenceQuery}
              onQuery={setReferenceQuery}
              onClose={() => {
                setReferencePicker(false);
                input.current?.focus();
              }}
              onBusy={setReferenceLoading}
              onAdded={(title) => {
                setInstruction((value) =>
                  value.replace(
                    /(^|\s)@[^\s@]*$/,
                    (_match, prefix) => `${prefix}「${title}」`
                  )
                );
                input.current?.focus();
              }}
            />
            {history.length === 0 && !busy && (
              <div className="notes-ai-welcome">
                <strong>
                  {scoped ? '想怎麼修改這段內容？' : '這篇筆記需要什麼協助？'}
                </strong>
                <p>
                  直接輸入要求，或從下面選一個開始。建議接受後才會寫入筆記。
                </p>
              </div>
            )}
            {history.length > 0 && (
              <ol className="notes-ai-conversation" aria-label="本次對話">
                {history.map((message) => (
                  <li key={message.id} data-role={message.role}>
                    <span>{message.role === 'user' ? '你' : 'AI 助手'}</span>
                    {message.role === 'assistant' ? (
                      <details>
                        <summary>查看這一版回覆</summary>
                        <p>{message.content}</p>
                      </details>
                    ) : (
                      <p>{message.content}</p>
                    )}
                  </li>
                ))}
              </ol>
            )}
            {result && (
              <div className="notes-ai-result" ref={resultRef}>
                <label>
                  建議草稿
                  <textarea
                    aria-label="建議草稿"
                    value={result}
                    disabled={busy}
                    onChange={(event) => setResult(event.target.value)}
                    rows={scoped ? 5 : 8}
                  />
                </label>
                <p>
                  {stale
                    ? '筆記已變更，請重新產生草稿後再套用。'
                    : '確認後套用；也可以繼續輸入要求調整。'}
                </p>
                {canReplace && (
                  <button
                    type="button"
                    disabled={stale || busy || !result.trim()}
                    onClick={() => onApply(result, original, 'replace')}
                  >
                    取代{scopeLabel === '選取文字' ? '選取文字' : '區塊正文'}
                  </button>
                )}
                <button
                  type="button"
                  disabled={stale || busy || !result.trim()}
                  onClick={() => onApply(result, original, 'append')}
                >
                  {scoped ? '插入區塊下方' : '加入筆記末尾'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    run.current++;
                    abort.current?.abort();
                    setBusy(false);
                    setResult('');
                    setError('');
                  }}
                >
                  捨棄草稿
                </button>
                <details className="notes-ai-original">
                  <summary>查看送出的原文</summary>
                  <pre>{sentContext}</pre>
                </details>
                {canReplace && (
                  <details className="notes-ai-comparison">
                    <summary>比較修改</summary>
                    <div>
                      <section aria-label="修改前">
                        <strong>修改前</strong>
                        <del>{sentContext}</del>
                      </section>
                      <section aria-label="修改後">
                        <strong>修改後</strong>
                        <ins>{result}</ins>
                      </section>
                    </div>
                  </details>
                )}
              </div>
            )}
            {sourceChanged && (
              <p role="alert">
                筆記已變更，請重新開始對話。
                {!locked && (
                  <button type="button" onClick={restart}>
                    使用最新筆記重新開始
                  </button>
                )}
              </p>
            )}
            {historyFull && (
              <p role="alert">本次對話已達長度上限，請重新開始。</p>
            )}
          </div>
          <form
            className="notes-ai-composer"
            onSubmit={(event) => {
              event.preventDefault();
              void generate();
            }}
          >
            <div
              className="notes-ai-quick-actions"
              role="group"
              aria-label="快捷寫作任務"
            >
              {shortcuts.map(([value, label, prompt]) => (
                <button
                  key={value}
                  type="button"
                  disabled={busy || locked || sourceChanged || historyFull}
                  onClick={() => {
                    setInstruction(prompt);
                    input.current?.focus();
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            <fieldset
              disabled={
                busy ||
                referenceLoading ||
                !ready ||
                locked ||
                sourceChanged ||
                historyFull
              }
            >
              <label>
                希望如何協助？
                <textarea
                  ref={input}
                  maxLength={4000}
                  value={instruction}
                  onChange={(event) => {
                    setInstruction(event.target.value);
                    setError('');
                    const mention =
                      event.target.value.match(/(?:^|\s)@([^\s@]*)$/);
                    if (mention && !history.length) {
                      setReferenceQuery(mention[1]);
                      setReferencePicker(true);
                    }
                  }}
                  aria-label="AI 指令"
                  placeholder={
                    history.length
                      ? '繼續追問，例如：再短一點，保留技術名詞'
                      : scoped
                        ? '例如：讓這段更清楚，保留技術細節'
                        : '例如：找出這篇筆記的缺漏，給我修改建議'
                  }
                  onKeyDown={(event) => {
                    if (
                      event.key === 'Enter' &&
                      (event.metaKey || event.ctrlKey) &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void generate();
                    }
                  }}
                />
              </label>
              <button type="submit" disabled={combinedContext.length > 80000}>
                {error ? '重試產生' : history.length ? '送出追問' : '產生草稿'}
              </button>
            </fieldset>
            <button
              type="button"
              disabled={
                !notes.length ||
                busy ||
                referenceLoading ||
                locked ||
                history.length > 0
              }
              onClick={() => {
                setReferenceQuery('');
                setReferencePicker(true);
              }}
            >
              @ 引用筆記
            </button>
            {busy && (
              <button
                type="button"
                onClick={() => {
                  run.current++;
                  abort.current?.abort();
                  setBusy(false);
                  setError('已取消，沒有修改筆記');
                }}
              >
                取消產生
              </button>
            )}
            <small>⌘ / Ctrl + Enter 送出 · 對話僅保留於本次開啟</small>
          </form>
        </>
      )}
      {locked && <p role="alert">選取範圍已過期，請重新選取文字後開啟助手。</p>}
      {combinedContext.length > 80000 && (
        <p role="alert">正文與引用超過 80,000 字，請移除部分來源或縮小內容。</p>
      )}
      {error && <p role="alert">{error}</p>}
      <span role="status" className="notes-ai-status">
        {busy ? 'AI 正在撰寫草稿…' : result ? '草稿已準備好' : ''}
      </span>
    </section>
  );
  return createPortal(content, document.body);
}
