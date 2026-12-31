import '../../../styles/companion.css';
import {
  ChevronDown,
  ChevronLeft,
  History,
  Pencil,
  Plus,
  Send,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { errorText, fetchJson } from '../request-utils';
import { Avatar2D, type Emotion, type TouchPart } from './Avatar2D';
import { CompanionEditor } from './CompanionEditor';
import { CompanionMemories } from './CompanionMemories';
import { companionGreeting } from './companion-greeting';
import { speak } from './companion-speech';
import type {
  Companion,
  CompanionDay,
  CompanionMessage,
  CompanionState,
} from './companion-types';

const MUTE_KEY = 'companion-muted';
const CURRENT_KEY = 'companion-current';

/**
 * 陪伴: pick a companion and talk; each answers with a face and a voice.
 * Every day of talk is one MDX file per companion, like the diary.
 */
export function CompanionApp() {
  const [state, setState] = useState<CompanionState>();
  const [currentId, setCurrentId] = useState(
    () => localStorage.getItem(CURRENT_KEY) ?? ''
  );
  const [day, setDay] = useState<CompanionDay>();
  const [shownDay, setShownDay] = useState('');
  const [emotion, setEmotion] = useState<Emotion>('neutral');
  const [mouth, setMouth] = useState(0);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<'new' | 'current'>();
  const [logOpen, setLogOpen] = useState(false);
  const [muted, setMuted] = useState(
    () => localStorage.getItem(MUTE_KEY) === '1'
  );
  const picker = useRef<HTMLDialogElement>(null);
  const stopSpeech = useRef<() => void>(() => {});
  const stage = useRef<HTMLDivElement>(null);

  const current =
    state?.companions.find((item) => item.id === currentId) ??
    state?.companions[0];
  const today = state?.today ?? '';

  useEffect(() => {
    document.title = '陪伴';
    fetchJson<CompanionState>('/api/companion', { cache: 'no-store' })
      .then(setState)
      .catch((reason) =>
        setNotice(
          reason instanceof TypeError
            ? '連不到伺服器，連線後再聊。'
            : errorText(reason)
        )
      );
    return () => stopSpeech.current();
  }, []);
  // iOS pans the page up for the keyboard and hides the face; pin the app
  // to what is visible instead, so the stage shrinks.
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const root = document.documentElement.style;
    const fitView = () => {
      root.setProperty('--companion-height', `${view.height}px`);
      root.setProperty('--companion-top', `${view.offsetTop}px`);
    };
    fitView();
    view.addEventListener('resize', fitView);
    view.addEventListener('scroll', fitView);
    return () => {
      view.removeEventListener('resize', fitView);
      view.removeEventListener('scroll', fitView);
    };
  }, []);

  const loadDay = useCallback(async (id: string, date: string) => {
    const data = await fetchJson<CompanionDay>(
      `/api/companion/day?id=${encodeURIComponent(id)}&day=${date}`,
      { cache: 'no-store' }
    );
    setDay(data);
    setShownDay(date);
  }, []);
  const currentKey = current?.id;
  useEffect(() => {
    if (!currentKey || !today) return;
    setEmotion('neutral');
    loadDay(currentKey, today).catch((reason) => setNotice(errorText(reason)));
  }, [currentKey, today, loadDay]);

  const choose = (companion: Companion) => {
    stopSpeech.current();
    localStorage.setItem(CURRENT_KEY, companion.id);
    setCurrentId(companion.id);
    setNotice('');
    picker.current?.close();
  };

  const todays = shownDay === today ? (day?.chat.messages ?? []) : [];
  const last = todays.at(-1);
  // Worked out when the day loads, not on every render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: day is the trigger.
  const greeting = useMemo(
    () =>
      // Wait for the day, or a first-meeting hello would flash.
      current && today && day
        ? companionGreeting({
            name: current.name,
            now: new Date(),
            today,
            days: day.days,
            lastAt: todays.at(-1)?.at,
          })
        : '',
    [current?.name, today, day]
  );
  const line =
    notice ||
    (state && !state.ready
      ? '私人 AI 還沒設定：到筆記的設定 › AI 設定私人模型。'
      : greeting ||
        (last?.role === 'assistant'
          ? last.error
            ? `（${last.error}）`
            : last.content
          : `嗨，我是${current?.name ?? '……'}。`));

  const send = async (payload: { text?: string; touch?: TouchPart }) => {
    if (waiting || !current) return;
    stopSpeech.current();
    setWaiting(true);
    setNotice('');
    setEmotion('thinking');
    try {
      const data = await fetchJson<{
        chat: CompanionDay['chat'];
        emotion: Emotion;
        memories: string[];
      }>('/api/companion/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companionId: current.id, ...payload }),
      });
      const date = data.chat.id;
      setDay((old) => ({
        chat: data.chat,
        days: old?.days.includes(date)
          ? old.days
          : [date, ...(old?.days ?? [])],
        memories: data.memories,
      }));
      setShownDay(date);
      const reply = data.chat.messages.at(-1);
      if (reply?.error) {
        setEmotion('sad');
      } else {
        setEmotion(data.emotion);
        stopSpeech.current = speak(reply?.content ?? '', {
          muted,
          onMouth: setMouth,
          ...current.voice,
        });
      }
    } catch (reason) {
      setEmotion('sad');
      setNotice(
        reason instanceof TypeError
          ? '連不到伺服器，連線後再聊。'
          : errorText(reason)
      );
    } finally {
      setWaiting(false);
    }
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const said = text.trim();
    if (!said) return;
    setText('');
    void send({ text: said });
  };
  // Eyes follow the finger or the pointer over the stage.
  const follow = (clientX: number, clientY: number) => {
    const box = stage.current?.getBoundingClientRect();
    if (!box) return;
    const clamp = (n: number) => Math.max(-1, Math.min(1, n));
    setGaze({
      x: clamp(((clientX - box.left) / box.width) * 2 - 1),
      y: clamp(((clientY - box.top) / box.height) * 2 - 1),
    });
  };

  if (editing && state)
    return (
      <main className="companion-app">
        <CompanionEditor
          companion={editing === 'current' ? current : undefined}
          defaultModel={state.defaultModel}
          onCancel={() => setEditing(undefined)}
          onDeleted={(companions) => {
            stopSpeech.current();
            setState({ ...state, companions });
            setCurrentId(companions[0]?.id ?? '');
            localStorage.setItem(CURRENT_KEY, companions[0]?.id ?? '');
            setEditing(undefined);
          }}
          onSaved={(saved) => {
            setState({
              ...state,
              companions: [
                ...state.companions.filter((item) => item.id !== saved.id),
                saved,
              ].sort((a, b) => a.name.localeCompare(b.name)),
            });
            choose(saved);
            setEditing(undefined);
          }}
        />
      </main>
    );

  return (
    <main className="companion-app">
      <header className="companion-bar">
        <a href="/app" className="companion-back">
          <ChevronLeft size={22} aria-hidden="true" />
          App
        </a>
        <button
          type="button"
          className="companion-title-button"
          aria-haspopup="dialog"
          onClick={() => picker.current?.showModal()}
        >
          <h1>{current?.name ?? '陪伴'}</h1>
          <ChevronDown size={16} aria-hidden="true" />
        </button>
        <div className="companion-bar-actions">
          <button
            type="button"
            className="companion-icon-button companion-log-toggle"
            aria-label="對話紀錄"
            aria-expanded={logOpen}
            onClick={() => setLogOpen(!logOpen)}
          >
            <History size={20} />
          </button>
          <button
            type="button"
            className="companion-icon-button"
            aria-label="編輯伴侶"
            disabled={!current}
            onClick={() => setEditing('current')}
          >
            <Pencil size={19} />
          </button>
          <button
            type="button"
            className="companion-icon-button"
            aria-label={muted ? '開啟聲音' : '關閉聲音'}
            aria-pressed={!muted}
            onClick={() => {
              setMuted(!muted);
              localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
              if (!muted) stopSpeech.current();
            }}
          >
            {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
          </button>
        </div>
      </header>
      <div className="companion-main">
        <div className="companion-talk">
          <div
            className="companion-stage"
            ref={stage}
            onPointerMove={(event) => follow(event.clientX, event.clientY)}
            onPointerLeave={() => setGaze({ x: 0, y: 0 })}
          >
            {current && (
              <Avatar2D
                emotion={emotion}
                mouth={mouth}
                gaze={gaze}
                appearance={current.look}
                onTouch={(part) => void send({ touch: part })}
              />
            )}
          </div>
          <p className="companion-line" aria-live="polite">
            {waiting ? '……' : line}
          </p>
          <form className="companion-input" onSubmit={submit}>
            <input
              aria-label="想說的話"
              placeholder="說點什麼…"
              value={text}
              enterKeyHint="send"
              onChange={(event) => setText(event.target.value)}
            />
            <button
              type="submit"
              className="companion-icon-button"
              aria-label="送出"
              disabled={waiting || !text.trim() || !current}
            >
              <Send size={20} />
            </button>
          </form>
        </div>
        <aside
          className="companion-log"
          data-open={logOpen || undefined}
          aria-label="對話紀錄"
        >
          <div className="companion-log-head">
            <select
              aria-label="日期"
              value={shownDay}
              onChange={(event) =>
                current &&
                void loadDay(current.id, event.target.value).catch((reason) =>
                  setNotice(errorText(reason))
                )
              }
            >
              {[...new Set([today, ...(day?.days ?? [])])]
                .filter(Boolean)
                .map((date) => (
                  <option key={date} value={date}>
                    {date === today ? `今天（${date}）` : date}
                  </option>
                ))}
            </select>
            <button
              type="button"
              className="companion-text-button companion-log-done"
              onClick={() => setLogOpen(false)}
            >
              完成
            </button>
          </div>
          <Transcript
            messages={day?.chat.messages ?? []}
            name={current?.name ?? ''}
          />
          {current && day && (
            <CompanionMemories
              companionId={current.id}
              memories={day.memories}
              onChange={(memories) => setDay({ ...day, memories })}
            />
          )}
        </aside>
      </div>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog natively; this is the backdrop tap. */}
      <dialog
        ref={picker}
        className="companion-picker"
        aria-label="選擇伴侶"
        onClick={(event) => {
          if (event.target === event.currentTarget) picker.current?.close();
        }}
      >
        <ul>
          {state?.companions.map((companion) => (
            <li key={companion.id}>
              <button
                type="button"
                aria-current={companion.id === current?.id || undefined}
                onClick={() => choose(companion)}
              >
                <span
                  className="companion-swatch"
                  style={{ background: companion.look.hairColor }}
                  aria-hidden="true"
                />
                {companion.name}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onClick={() => {
                picker.current?.close();
                setEditing('new');
              }}
            >
              <Plus size={18} aria-hidden="true" />
              新伴侶
            </button>
          </li>
        </ul>
      </dialog>
    </main>
  );
}

function Transcript({
  messages,
  name,
}: {
  messages: CompanionMessage[];
  name: string;
}) {
  if (!messages.length)
    return <p className="companion-log-empty">這天還沒有聊天。</p>;
  return (
    <ol className="companion-transcript">
      {messages.map((message, index) => (
        <li
          // biome-ignore lint/suspicious/noArrayIndexKey: messages only append.
          key={`${index}-${message.at}`}
          data-role={message.role}
        >
          <span className="companion-who">
            {message.role === 'user' ? '我' : name}
            {message.at &&
              ` · ${new Date(message.at).toLocaleTimeString('zh-TW', {
                hour: '2-digit',
                minute: '2-digit',
              })}`}
          </span>
          <p>{message.error ? `（${message.error}）` : message.content}</p>
        </li>
      ))}
    </ol>
  );
}
