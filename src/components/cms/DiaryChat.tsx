import { ImagePlus, SendHorizontal, X } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';

/** A text message waiting for the server (sent offline). */
export type QueuedDiaryMessage = {
  workspaceId: string;
  day: string;
  time: string;
  text: string;
};

const QUEUE_KEY = 'diary-chat-queue';

export function readDiaryQueue(): QueuedDiaryMessage[] {
  try {
    const value = JSON.parse(localStorage.getItem(QUEUE_KEY) ?? '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
}

function writeDiaryQueue(queue: QueuedDiaryMessage[]) {
  if (queue.length) localStorage.setItem(QUEUE_KEY, JSON.stringify(queue));
  else localStorage.removeItem(QUEUE_KEY);
}

export function queueDiaryMessage(message: QueuedDiaryMessage) {
  writeDiaryQueue([...readDiaryQueue(), message]);
}

/**
 * Sends queued messages in order. One that the server refuses (a 4xx) is
 * dropped; a network failure stops and keeps the rest for next time.
 * Returns how many were sent.
 */
export async function flushDiaryQueue(
  send: (message: QueuedDiaryMessage) => Promise<void>
) {
  let sent = 0;
  for (const message of readDiaryQueue()) {
    try {
      await send(message);
      sent++;
    } catch (reason) {
      const status = (reason as { status?: number })?.status;
      if (!status || status >= 500) break;
    }
    writeDiaryQueue(readDiaryQueue().slice(1));
  }
  return sent;
}

/** `HH:MM` of a moment, in this device's time. */
export function chatTime(now: Date) {
  return `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
}

/**
 * Taps on the bar's buttons keep the keyboard up. Letting the message box
 * blur would drop the bar to its place above the tab bar mid-tap on iOS, so
 * the tap would land on something else. Mouse clicks go through `onClick`.
 */
function keepKeyboard(action: () => void) {
  return {
    onMouseDown: (event: { preventDefault: () => void }) =>
      event.preventDefault(),
    onTouchEnd: (event: {
      preventDefault: () => void;
      currentTarget: HTMLButtonElement;
    }) => {
      // No click follows a cancelled touchend, so the action runs once.
      event.preventDefault();
      if (!event.currentTarget.disabled) action();
    },
  };
}

/**
 * 日記's chat bar under today's page: a message and photos go to the end of
 * the day without opening the editor.
 */
export function DiaryChatBar({
  pending,
  onSend,
  hint,
}: {
  /** Messages for this day still waiting to be sent. */
  pending: QueuedDiaryMessage[];
  onSend: (text: string, files: File[]) => Promise<void>;
  /** A question to answer (the greeting's 回覆) in place of the usual prompt. */
  hint?: string;
}) {
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  // The box grows with what is typed, up to about five lines.
  // biome-ignore lint/correctness/useExhaustiveDependencies: text drives the height.
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
  }, [text]);
  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    if (sending || (!text.trim() && !files.length)) return;
    setSending(true);
    try {
      await onSend(text.trim(), files);
      setText('');
      setFiles([]);
    } finally {
      setSending(false);
    }
  };
  return (
    <form className="diary-chat" onSubmit={submit} aria-label="寫今天">
      {pending.map((message, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the queue only grows at the end.
        <div key={index} className="diary-timed diary-chat-pending">
          <time>{message.time}</time>
          <p>{message.text}</p>
          <small>等待送出</small>
        </div>
      ))}
      {files.length > 0 && (
        <ul className="diary-chat-files" aria-label="要送出的照片">
          {files.map((file, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: two picks can share a name.
            <li key={`${file.name}-${index}`}>
              {file.name}
              <button
                type="button"
                aria-label={`移除 ${file.name}`}
                onClick={() =>
                  setFiles((current) => current.filter((f) => f !== file))
                }
              >
                <X size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="diary-chat-row">
        <button
          type="button"
          aria-label="加照片"
          disabled={sending}
          onClick={() => photoRef.current?.click()}
          {...keepKeyboard(() => photoRef.current?.click())}
        >
          <ImagePlus size={20} aria-hidden="true" />
        </button>
        <input
          ref={photoRef}
          type="file"
          accept="image/*,video/*"
          multiple
          hidden
          onChange={(event) => {
            const picked = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = '';
            setFiles((current) => [...current, ...picked]);
          }}
        />
        <textarea
          ref={boxRef}
          rows={1}
          value={text}
          placeholder={hint ?? '今天發生什麼事？'}
          aria-label="訊息"
          enterKeyHint="send"
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // Enter sends on a keyboard; Shift+Enter and IME composition do not.
            if (
              event.key === 'Enter' &&
              !event.shiftKey &&
              !event.nativeEvent.isComposing &&
              !matchMedia('(pointer: coarse)').matches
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
          {...keepKeyboard(() => void submit())}
          disabled={sending || (!text.trim() && !files.length)}
        >
          <SendHorizontal size={18} aria-hidden="true" />
        </button>
      </div>
    </form>
  );
}
