import { useEffect, useRef, useState } from 'react';
import { aiRequest } from './ServerSettings';

// Treat generated text as text. Never let a provider create executable MDX.
export function aiTextToMdx(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/[\\`*_[\]{}<>#!|~]/g, (character) => `\\${character}`)
    .replace(
      /^([ \t\uFEFF]*)(import|export)(?=\s)/gm,
      (_match, prefix, word) =>
        `${prefix}&#${word.charCodeAt(0)};${word.slice(1)}`
    );
}
const instructions = {
  tidy: '整理這篇筆記的用字與段落，保留原意，回傳可讀的文字。',
  summary: '摘要這篇筆記的重點，保留重要技術資訊。',
  continue: '依照這篇筆記的上下文，撰寫接續的段落。',
  custom: '',
};
export function AiAssistant({
  context,
  onApply,
  onClose,
  onSettings,
}: {
  context: string;
  onApply: (text: string, original: string) => void;
  onClose: () => void;
  onSettings: () => void;
}) {
  const [action, setAction] = useState<keyof typeof instructions>('summary');
  const [instruction, setInstruction] = useState('');
  const [result, setResult] = useState('');
  const [original, setOriginal] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ready, setReady] = useState<boolean>();
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    aiRequest<{ enabled: boolean; model: string }>(
      'settings',
      undefined,
      controller.signal
    )
      .then((settings) => setReady(settings.enabled && Boolean(settings.model)))
      .catch((error) => {
        if (!controller.signal.aborted) setError(error.message);
      });
    return () => {
      controller.abort();
      abort.current?.abort();
    };
  }, []);
  const stale = Boolean(result && original !== context);
  return (
    <section className="notes-ai-panel" aria-label="AI 助手">
      <header>
        <strong>✦ AI 助手</strong>
        <button type="button" aria-label="關閉 AI 助手" onClick={onClose}>
          ✕
        </button>
      </header>
      <p>
        範圍：目前筆記正文（{context.length.toLocaleString()}{' '}
        字）。產生時會傳送至設定的模型服務。
      </p>
      {ready === false ? (
        <p>
          尚未啟用 AI。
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
            setOriginal(context);
            const controller = new AbortController();
            abort.current = controller;
            try {
              const data = await aiRequest<{ text: string }>(
                'ai',
                { instruction: instructions[action] || instruction, context },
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
          <fieldset disabled={busy || ready === undefined}>
            <label>
              寫作任務
              <select
                value={action}
                onChange={(event) =>
                  setAction(event.target.value as keyof typeof instructions)
                }
              >
                <option value="summary">摘要重點</option>
                <option value="tidy">整理文字</option>
                <option value="continue">接續撰寫</option>
                <option value="custom">自訂指令</option>
              </select>
            </label>
            {action === 'custom' && (
              <label>
                指令
                <textarea
                  required
                  maxLength={4000}
                  value={instruction}
                  onChange={(event) => setInstruction(event.target.value)}
                  placeholder="希望如何協助這篇筆記？"
                />
              </label>
            )}
            <button type="submit" disabled={context.length > 80000}>
              {busy ? '產生中…' : '產生草稿'}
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
      {context.length > 80000 && (
        <p role="alert">目前筆記超過 80,000 字，請先縮小內容。</p>
      )}
      {error && <p role="alert">{error}</p>}
      {result && (
        <div className="notes-ai-result">
          <label>
            建議草稿
            <textarea
              aria-label="建議草稿"
              value={result}
              onChange={(event) => setResult(event.target.value)}
              rows={8}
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
            onClick={() => onApply(result, original)}
          >
            加入筆記末尾
          </button>
        </div>
      )}
      <span role="status" className="notes-ai-status">
        {busy ? 'AI 正在撰寫草稿…' : result ? '草稿已準備好' : ''}
      </span>
    </section>
  );
}
