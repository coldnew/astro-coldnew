import { ArrowUp, MessageCirclePlus } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { keepKeyboard } from './DiaryChat';
import { fetchJson } from './request-utils';

type Message = {
  role: 'user' | 'assistant';
  at: string;
  content: string;
  error?: string;
};
type Chat = { id: string; title: string; messages: Message[] };
type ChatSummary = { id: string; title: string; updatedAt: string };

const RECORD = 'diary-ai-record';

/** An answer's `[2026-12-20]` dates as links that open that day. */
export function answerParts(text: string) {
  return (
    text
      // The chat file escapes MDX characters (`\<`); bold marks are dropped.
      .replace(/\\([{}<>\\])/g, '$1')
      .replace(/\*\*/g, '')
      .split(/\[(\d{4}-\d{2}-\d{2})\]/)
      .map((part, index) => (index % 2 ? { day: part } : { text: part })) as (
      | { day: string }
      | { text: string }
    )[]
  );
}

/**
 * 日記's AI tab: ask the diary about earlier days. With 記到今天 on, what
 * you type is also written to today (as the chat bar does, queued when
 * offline); the AI's answers stay in the chat. Without the private AI, or
 * offline, only the answer fails: the words still reach today.
 */
// A network failure is "Load failed" / "Failed to fetch" in the browser.
const failure = (reason: unknown) =>
  reason instanceof TypeError ? '連不到伺服器' : (reason as Error).message;

export function DiaryAi({
  workspaceId,
  greeting,
  onOpenDay,
  onRecord,
}: {
  workspaceId: string;
  /** 回覆 on 記錄's greeting: a new chat that opens with this question. */
  greeting?: string;
  onOpenDay: (day: string) => void;
  onRecord: (text: string) => Promise<void>;
}) {
  const [ready, setReady] = useState<boolean>();
  const [chats, setChats] = useState<ChatSummary[]>([]);
  const [chat, setChat] = useState<Chat>();
  const [opening, setOpening] = useState(greeting);
  const [text, setText] = useState('');
  const [record, setRecord] = useState(
    () => localStorage.getItem(RECORD) !== 'off'
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const endRef = useRef<HTMLDivElement>(null);
  const base = `/api/cms/daily/chats?workspace=${encodeURIComponent(workspaceId)}`;

  useEffect(() => {
    let live = true;
    fetchJson<{ ready: boolean; chats: ChatSummary[] }>(base)
      .then((data) => {
        if (!live) return;
        setReady(data.ready);
        setChats(data.chats);
      })
      .catch(() => live && setError('暫時無法使用：連不到伺服器'));
    return () => {
      live = false;
    };
  }, [base]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: scroll on each new message.
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'end' });
  }, [chat, busy]);

  const open = async (id: string) => {
    setError('');
    try {
      const data = await fetchJson<{ chat: Chat }>(
        `${base}&id=${encodeURIComponent(id)}`
      );
      setOpening(undefined);
      setChat(data.chat);
    } catch (reason) {
      setError(`暫時無法使用：${failure(reason)}`);
    }
  };
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const question = text.trim();
    if (!question || busy) return;
    setBusy(true);
    setError('');
    const asked: Message = {
      role: 'user',
      at: new Date().toISOString(),
      content: question,
    };
    // Shown right away; the saved chat replaces it.
    setChat((current) => ({
      id: current?.id ?? '',
      title: current?.title ?? question,
      messages: [
        ...(current?.messages ??
          (opening ? [{ role: 'assistant', at: '', content: opening }] : [])),
        asked,
      ] as Message[],
    }));
    setText('');
    try {
      if (record) await onRecord(question);
    } catch {
      setError('沒有記到今天，請到今天再送一次');
    }
    try {
      const data = await fetchJson<{ chat: Chat }>('/api/cms/daily/chats/ask', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          workspaceId,
          chatId: chat?.id || undefined,
          question,
          greeting: chat ? undefined : opening,
        }),
      });
      setChat(data.chat);
      setOpening(undefined);
    } catch (reason) {
      setError(`暫時無法使用：${failure(reason)}`);
    } finally {
      setBusy(false);
    }
  };

  const messages =
    chat?.messages ??
    (opening ? [{ role: 'assistant' as const, at: '', content: opening }] : []);
  return (
    <section className="diary-ai" aria-label="和日記聊天">
      {ready === false && (
        <p className="diary-ai-note">
          要先在設定 → AI → 私人 AI 填本機模型（例如 Ollama），才能問日記。
          {record && '「記到今天」照常會把你的話寫進今天。'}
        </p>
      )}
      {messages.length === 0 && (
        <div className="diary-ai-empty">
          <p className="diary-muted">
            問問以前的日子，例如「上次去的拉麵店叫什麼？」
          </p>
          {chats.length > 0 && (
            <ul aria-label="之前的對話">
              {chats.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <button type="button" onClick={() => void open(item.id)}>
                    {item.title || '（沒有標題）'}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <ol className="diary-ai-messages">
        {messages.map((message, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: messages only append.
            key={index}
            className={`diary-ai-${message.role}`}
          >
            {message.error ? (
              <span className="diary-muted">暫時無法使用：{message.error}</span>
            ) : (
              answerParts(message.content).map((part, at) =>
                'day' in part ? (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: fixed text.
                    key={at}
                    type="button"
                    className="diary-ai-day"
                    onClick={() => onOpenDay(part.day)}
                  >
                    {part.day.slice(5).replace('-', '/')}
                  </button>
                ) : (
                  // biome-ignore lint/suspicious/noArrayIndexKey: fixed text.
                  <span key={at}>{part.text}</span>
                )
              )
            )}
          </li>
        ))}
        {busy && <li className="diary-ai-assistant diary-muted">想一下…</li>}
      </ol>
      {error && (
        <p className="diary-muted" role="status">
          {error}
        </p>
      )}
      <div ref={endRef} />
      <form className="diary-chat" onSubmit={submit} aria-label="問日記">
        <div className="diary-ai-bar">
          <label>
            <input
              type="checkbox"
              checked={record}
              onChange={(event) => {
                setRecord(event.target.checked);
                localStorage.setItem(
                  RECORD,
                  event.target.checked ? 'on' : 'off'
                );
              }}
            />
            記到今天
          </label>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setChat(undefined);
                setOpening(undefined);
                setError('');
              }}
            >
              <MessageCirclePlus size={16} aria-hidden="true" /> 新對話
            </button>
          )}
        </div>
        <div className="diary-chat-row">
          <textarea
            rows={1}
            value={text}
            placeholder="問日記…"
            aria-label="問題"
            enterKeyHint="send"
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (
                event.key === 'Enter' &&
                !event.shiftKey &&
                !event.nativeEvent.isComposing
              ) {
                event.preventDefault();
                void submit();
              }
            }}
          />
          <button
            type="submit"
            className="diary-chat-send"
            aria-label="送出"
            disabled={busy || !text.trim()}
            {...keepKeyboard(() => void submit())}
          >
            <ArrowUp size={18} aria-hidden="true" />
          </button>
        </div>
      </form>
    </section>
  );
}
