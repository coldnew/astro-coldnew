import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { aiRequest } from './ServerSettings';
import { TwitterImporter } from './TwitterImporter';
import { findXPostUrl, type XPostSnapshot } from './x-post-model';

export { aiTextToMdx } from './ai-text';

const instructions = {
  tidy: '整理提供的內容的用字與段落，保留原意，回傳可讀的文字。',
  summary: '摘要提供的內容的重點，保留重要技術資訊。',
  continue: '依照提供的內容的上下文，撰寫接續的段落。',
  translate: '將提供的內容翻譯成繁體中文，保留程式碼、技術名詞及原意。',
  shorten: '精簡提供的內容，保留核心資訊與原意。',
  twitter: '',
  custom: '',
};
export function AiAssistant({
  context,
  onApply,
  onClose,
  onSettings,
  documentVersion = context,
  scopeLabel = '目前筆記正文',
  canReplace = false,
  locked = false,
  scoped = false,
  onImportPost,
  selectedPostUrl,
  canConvertPost = false,
}: {
  context: string;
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
}) {
  const [action, setAction] = useState<keyof typeof instructions>(
    selectedPostUrl ? 'twitter' : 'summary'
  );
  const [instruction, setInstruction] = useState('');
  const [result, setResult] = useState('');
  const [original, setOriginal] = useState('');
  const [sentContext, setSentContext] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState<boolean>();
  const [configurationIssue, setConfigurationIssue] = useState('');
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    aiRequest<{
      enabled: boolean;
      model: string;
      endpoint: string;
      hasApiKey: boolean;
    }>('settings', undefined, controller.signal)
      .then((settings) => {
        const missingKey =
          new URL(settings.endpoint).hostname === 'api.openai.com' &&
          !settings.hasApiKey;
        const issue = !settings.enabled
          ? '尚未啟用 AI。'
          : !settings.model
            ? '尚未選擇模型。'
            : missingKey
              ? '目前使用 OpenAI API，但尚未設定 API 金鑰。'
              : '';
        setConfigurationIssue(issue);
        setReady(!issue);
      })
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => {
      controller.abort();
      abort.current?.abort();
    };
  }, []);
  const stale = Boolean(result && (original !== documentVersion || locked));
  const content = (
    <section
      className="notes-ai-panel cms-workspace-surface"
      data-drawer="true"
      data-scoped={scoped ? 'true' : undefined}
      aria-label="AI 助手"
    >
      <header>
        <strong>✦ AI 助手</strong>
        <button type="button" aria-label="關閉 AI 助手" onClick={onClose}>
          ✕
        </button>
      </header>
      <p>
        範圍：{scopeLabel}（{context.length.toLocaleString()} 字）。
        {action === 'twitter'
          ? '只擷取指定貼文；勾選 AI 整理後才送至模型。'
          : '產生時會傳送至設定的模型服務。'}
      </p>
      <label>
        寫作任務
        <select
          aria-label="寫作任務"
          value={action}
          onChange={(event) => {
            abort.current?.abort();
            setBusy(false);
            setResult('');
            setError('');
            setAction(event.target.value as keyof typeof instructions);
          }}
        >
          <option value="summary">摘要重點</option>
          <option value="tidy">整理文字</option>
          <option value="continue">接續撰寫</option>
          <option value="translate">翻譯成繁體中文</option>
          <option value="shorten">精簡內容</option>
          <option value="twitter">匯入 X／Twitter 貼文</option>
          <option value="custom">自訂指令</option>
        </select>
      </label>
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
      ) : ready === false ? (
        <p>
          {configurationIssue}
          <button type="button" onClick={onSettings}>
            開啟伺服器設定
          </button>
        </p>
      ) : (
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            setBusy(true);
            setError('');
            setResult('');
            setOriginal(documentVersion);
            setSentContext(context);
            const controller = new AbortController();
            abort.current = controller;
            try {
              const data = await aiRequest<{ text: string }>(
                'ai',
                {
                  instruction: [instructions[action], instruction.trim()]
                    .filter(Boolean)
                    .join('\n\n補充要求：'),
                  context,
                },
                controller.signal
              );
              if (!controller.signal.aborted) setResult(data.text);
            } catch (error) {
              if (!controller.signal.aborted)
                setError(
                  error instanceof Error ? error.message : String(error)
                );
            } finally {
              if (!controller.signal.aborted) setBusy(false);
            }
          }}
        >
          <div
            className="notes-ai-quick-actions"
            role="group"
            aria-label="快捷寫作任務"
          >
            {(
              [
                ['tidy', '整理文字'],
                ['summary', '摘要重點'],
                ['shorten', '精簡內容'],
                ['continue', '接續撰寫'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                disabled={busy || locked}
                aria-pressed={action === value}
                onClick={() => {
                  setAction(value);
                  setResult('');
                  setError('');
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <fieldset disabled={busy || ready === undefined || locked}>
            {
              <label>
                希望如何協助？
                <textarea
                  required={action === 'custom'}
                  maxLength={4000}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  aria-label="AI 指令"
                  placeholder={
                    scoped
                      ? '例如：讓這段更清楚，保留技術細節'
                      : '例如：整理這篇筆記的問題與待辦事項'
                  }
                />
              </label>
            }
            <button type="submit" disabled={context.length > 80000}>
              {busy ? '產生中…' : error ? '重試產生' : '產生草稿'}
            </button>
          </fieldset>
          {busy && (
            <button
              type="button"
              onClick={() => {
                abort.current?.abort();
                setBusy(false);
                setError('已取消');
              }}
            >
              取消產生
            </button>
          )}
        </form>
      )}
      {locked && <p role="alert">選取範圍已過期，請重新選取文字後開啟助手。</p>}
      {context.length > 80000 && (
        <p role="alert">目前筆記超過 80,000 字，請先縮小內容。</p>
      )}
      {error && <p role="alert">{error}</p>}
      {action !== 'twitter' && result && (
        <div className="notes-ai-result">
          <label>
            建議草稿
            <textarea
              aria-label="建議草稿"
              value={result}
              onChange={(event) => setResult(event.target.value)}
              rows={scoped ? 5 : 8}
            />
          </label>
          <p>
            {stale
              ? '筆記已變更，請重新產生草稿後再套用。'
              : '確認內容後加入筆記；原有內容會保留。'}
          </p>
          <button
            type="button"
            disabled={stale || !result.trim()}
            onClick={() => onApply(result, original, 'append')}
          >
            {scoped ? '插入區塊下方' : '加入筆記末尾'}
          </button>
          {canReplace && (
            <button
              type="button"
              disabled={stale || !result.trim()}
              onClick={() => onApply(result, original, 'replace')}
            >
              取代{scopeLabel === '選取文字' ? '選取文字' : '區塊正文'}
            </button>
          )}
          <button type="button" onClick={() => setResult('')}>
            捨棄草稿
          </button>
          <details className="notes-ai-original">
            <summary>查看送出的原文</summary>
            <pre>{sentContext}</pre>
          </details>
        </div>
      )}
      <span role="status" className="notes-ai-status">
        {busy ? 'AI 正在撰寫草稿…' : result ? '草稿已準備好' : ''}
      </span>
    </section>
  );
  return createPortal(content, document.body);
}
