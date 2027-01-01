import { ChevronLeft, Phone, Plus } from 'lucide-react';
import { Avatar2D, type Emotion } from './Avatar2D';
import type { Companion, CompanionMessage } from './companion-types';

/** A companion's face in a circle, for lists and headers. */
export function CompanionFace({
  companion,
  emotion = 'neutral',
  intensity,
}: {
  companion: Companion;
  emotion?: Emotion;
  intensity?: number;
}) {
  return (
    <span className="companion-face" aria-hidden="true">
      <Avatar2D
        emotion={emotion}
        intensity={intensity}
        mouth={0}
        gaze={{ x: 0, y: 0 }}
        appearance={companion.look}
        still
      />
    </span>
  );
}

/** Today: the time; earlier: the date. */
export function shortTime(at: string, today: string) {
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) return '';
  const day = `${when.getFullYear()}-${String(when.getMonth() + 1).padStart(2, '0')}-${String(when.getDate()).padStart(2, '0')}`;
  return day === today
    ? when.toLocaleTimeString('zh-TW', { hour: '2-digit', minute: '2-digit' })
    : `${when.getMonth() + 1}/${when.getDate()}`;
}

function preview(last: CompanionMessage | null | undefined) {
  if (!last) return '還沒聊過';
  const text = last.error ? '（沒有回覆）' : last.content;
  return last.role === 'user' ? `我：${text}` : text;
}

/**
 * 陪伴's first screen, like a messaging app: every companion with her last
 * message. Opening one goes to the thread.
 */
export function CompanionList({
  companions,
  currentId,
  today,
  onOpen,
  onNew,
}: {
  companions: (Companion & { last?: CompanionMessage | null })[];
  currentId: string;
  today: string;
  onOpen: (id: string) => void;
  onNew: () => void;
}) {
  const sorted = [...companions].sort(
    (a, b) =>
      (b.last?.at ?? '').localeCompare(a.last?.at ?? '') ||
      a.name.localeCompare(b.name)
  );
  return (
    <section className="companion-list" aria-label="伴侶">
      <header className="companion-bar">
        <a href="/app" className="companion-back">
          <ChevronLeft size={22} aria-hidden="true" />
          App
        </a>
        <h1>陪伴</h1>
        <button
          type="button"
          className="companion-icon-button"
          aria-label="新伴侶"
          onClick={onNew}
        >
          <Plus size={22} />
        </button>
      </header>
      <ul>
        {sorted.map((companion) => (
          <li key={companion.id}>
            <button
              type="button"
              aria-current={companion.id === currentId || undefined}
              onClick={() => onOpen(companion.id)}
            >
              <CompanionFace companion={companion} />
              <span className="companion-list-text">
                <span className="companion-list-name">
                  {companion.name}
                  {companion.last && (
                    <time dateTime={companion.last.at}>
                      {shortTime(companion.last.at, today)}
                    </time>
                  )}
                </span>
                <span className="companion-list-preview">
                  {companion.last?.via === 'call' && (
                    <Phone size={13} aria-label="通話" />
                  )}
                  {preview(companion.last)}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
