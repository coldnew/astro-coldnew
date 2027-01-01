import { ChevronLeft, Phone, Send, Settings2 } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import type { Emotion } from './Avatar2D';
import { CompanionFace, shortTime } from './CompanionList';
import type {
  Companion,
  CompanionChat,
  CompanionMessage,
} from './companion-types';

/** Ways to start when there is nothing today yet. */
export const STARTERS = [
  '問問我今天過得怎樣',
  '我們來玩二選一吧',
  '陪我專心一下',
  '說說你最近的事',
];

// The tap on her daily notification is told to the model as this (the
// `checkin` touch in scripts/ai/companion.mjs); the thread shows only her reply.
const CHECK_IN = '（點開了你傳來的通知';
const QUIET = '（通話中對方一陣子沒說話';

type Item =
  | { kind: 'day'; day: string }
  | { kind: 'message'; message: CompanionMessage }
  | { kind: 'call'; messages: CompanionMessage[] };

/** Days with separators; the turns of one call fold into one item. */
export function threadItems(chats: CompanionChat[]) {
  const items: Item[] = [];
  for (const chat of chats) {
    if (!chat.messages.length) continue;
    items.push({ kind: 'day', day: chat.id });
    for (const message of chat.messages) {
      if (
        message.role === 'user' &&
        (message.content.startsWith(CHECK_IN) ||
          message.content.startsWith(QUIET))
      )
        continue;
      const last = items.at(-1);
      if (message.via !== 'call') items.push({ kind: 'message', message });
      else if (last?.kind === 'call') last.messages.push(message);
      else items.push({ kind: 'call', messages: [message] });
    }
  }
  return items;
}

/** How long a call lasted, from its first to its last turn. */
export function callLength(messages: CompanionMessage[]) {
  const minutes = Math.round(
    (Date.parse(messages.at(-1)?.at ?? '') -
      Date.parse(messages[0]?.at ?? '')) /
      60_000
  );
  return minutes >= 1 ? `${minutes} 分鐘` : '不到 1 分鐘';
}

function dayLabel(day: string, today: string) {
  if (day === today) return '今天';
  const [year, month, date] = day.split('-').map(Number);
  return `${year === Number(today.slice(0, 4)) ? '' : `${year}年`}${month}月${date}日`;
}

function Bubble({
  message,
  today,
}: {
  message: CompanionMessage;
  today: string;
}) {
  return (
    <div className="companion-bubble" data-role={message.role}>
      <p>
        {message.error ? `（沒有回覆：${message.error}）` : message.content}
      </p>
      <time dateTime={message.at}>{shortTime(message.at, today)}</time>
    </div>
  );
}

/**
 * Messenger mode: a quiet text thread, no voice and only a small face, for
 * when there is no time (or network) for a call.
 */
export function CompanionThread({
  companion,
  emotion,
  intensity,
  today,
  chats,
  bond,
  hasEarlier,
  greeting,
  pending,
  waiting,
  queued = [],
  streamed = '',
  focusLeft,
  onStopFocus,
  notice,
  onEarlier,
  onSend,
  onCall,
  onEdit,
  onBack,
}: {
  companion: Companion;
  emotion: Emotion;
  intensity?: number;
  today: string;
  chats: CompanionChat[];
  /** How close you are, from the days talked (COMP18). */
  bond?: { name: string; days: number; next?: number };
  hasEarlier: boolean;
  greeting: string;
  pending: string;
  waiting: boolean;
  /** Sent after her reply; typing never waits for her. */
  queued?: string[];
  /** Her reply so far, while it comes in. */
  streamed?: string;
  /** Milliseconds left on 陪我專心一下, when it runs for her. */
  focusLeft?: number;
  onStopFocus?: () => void;
  notice: string;
  onEarlier: () => void;
  onSend: (text: string) => void;
  onCall: () => void;
  onEdit: () => void;
  onBack: () => void;
}) {
  const [text, setText] = useState('');
  const end = useRef<HTMLLIElement>(null);
  const items = threadItems(chats);
  const newest = chats.at(-1)?.messages.length ?? 0;
  // Follow new messages; loading an earlier day keeps the place.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the triggers are what was added at the end.
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [newest, pending, waiting, streamed, greeting, companion.id]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const said = text.trim();
    if (!said) return;
    setText('');
    onSend(said);
  };
  return (
    <section
      className="companion-thread"
      aria-label={`和${companion.name}的對話`}
    >
      <header className="companion-bar">
        <button
          type="button"
          className="companion-back companion-thread-back"
          onClick={onBack}
        >
          <ChevronLeft size={22} aria-hidden="true" />
          伴侶
        </button>
        <div className="companion-thread-title">
          <CompanionFace
            companion={companion}
            emotion={emotion}
            intensity={intensity}
          />
          <div>
            <h1>{companion.name}</h1>
            {bond && (
              <p
                className="companion-bond"
                title={
                  bond.next
                    ? `再聊 ${bond.next} 天會更親近`
                    : '你們已經很親密了'
                }
              >
                <span aria-hidden="true">{'\u2665\uFE0E'}</span> {bond.name} ·
                聊過 {bond.days} 天
              </p>
            )}
          </div>
        </div>
        <div className="companion-bar-actions">
          <button
            type="button"
            className="companion-icon-button"
            aria-label={`打給${companion.name}`}
            onClick={onCall}
          >
            <Phone size={20} />
          </button>
          <button
            type="button"
            className="companion-icon-button"
            aria-label="編輯伴侶"
            onClick={onEdit}
          >
            <Settings2 size={20} />
          </button>
        </div>
      </header>
      <ol className="companion-messages" aria-live="polite">
        {hasEarlier && (
          <li className="companion-earlier">
            <button
              type="button"
              className="companion-text-button"
              onClick={onEarlier}
            >
              較早的對話
            </button>
          </li>
        )}
        {items.map((item, index) =>
          item.kind === 'day' ? (
            <li key={`day-${item.day}`} className="companion-day">
              {dayLabel(item.day, today)}
            </li>
          ) : item.kind === 'message' ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: messages only append.
            <li key={`${index}-${item.message.at}`}>
              <Bubble message={item.message} today={today} />
            </li>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: messages only append.
            <li key={`${index}-call`}>
              <details className="companion-call-record">
                <summary>
                  <Phone size={15} aria-hidden="true" />
                  通話 · {callLength(item.messages)}
                  <time dateTime={item.messages[0]?.at}>
                    {shortTime(item.messages[0]?.at ?? '', today)}
                  </time>
                </summary>
                {item.messages.map((message, at) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: messages only append.
                  <Bubble key={at} message={message} today={today} />
                ))}
              </details>
            </li>
          )
        )}
        {greeting && !pending && (
          <li>
            <div className="companion-bubble" data-role="assistant">
              <p>{greeting}</p>
            </div>
          </li>
        )}
        {!pending &&
          !waiting &&
          !chats.some((chat) => chat.id === today && chat.messages.length) && (
            <li className="companion-starters">
              {STARTERS.map((starter) => (
                <button
                  key={starter}
                  type="button"
                  onClick={() => onSend(starter)}
                >
                  {starter}
                </button>
              ))}
            </li>
          )}
        {pending && (
          <li>
            <div className="companion-bubble" data-role="user">
              <p>{pending}</p>
            </div>
          </li>
        )}
        {waiting && streamed && (
          <li>
            <div
              className="companion-bubble companion-streaming"
              data-role="assistant"
            >
              <p>{streamed}</p>
            </div>
          </li>
        )}
        {waiting && !streamed && (
          <li>
            <div
              className="companion-bubble companion-typing"
              data-role="assistant"
              role="status"
              aria-label={`${companion.name}正在輸入`}
            >
              <span />
              <span />
              <span />
            </div>
          </li>
        )}
        {queued.map((said, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a queue only shifts and appends.
          <li key={index}>
            <div className="companion-bubble companion-queued" data-role="user">
              <p>{said}</p>
              <span className="companion-queued-note">待送出</span>
            </div>
          </li>
        ))}
        {notice && (
          <li className="companion-notice" role="alert">
            {notice}
          </li>
        )}
        <li ref={end} aria-hidden="true" />
      </ol>
      {focusLeft !== undefined && (
        <div className="companion-focus">
          <span role="timer" aria-label="專心剩下的時間">
            專心中 · {String(Math.floor(focusLeft / 60_000)).padStart(2, '0')}:
            {String(Math.floor(focusLeft / 1000) % 60).padStart(2, '0')}
          </span>
          <button type="button" onClick={onStopFocus}>
            結束
          </button>
        </div>
      )}
      <form className="companion-input" onSubmit={submit}>
        <input
          aria-label="想說的話"
          placeholder="傳訊息…"
          value={text}
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
        />
        <button
          type="submit"
          className="companion-icon-button"
          aria-label="送出"
          disabled={!text.trim()}
        >
          <Send size={20} />
        </button>
      </form>
    </section>
  );
}
