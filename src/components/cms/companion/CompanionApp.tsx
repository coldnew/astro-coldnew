import '../../../styles/companion.css';
import { ChevronLeft, Send, Volume2, VolumeX } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { errorText, fetchJson } from '../request-utils';
import { Avatar2D, type Emotion, type TouchPart } from './Avatar2D';
import { speak } from './companion-speech';

type Message = { role: 'user' | 'assistant'; content: string; error?: string };
type State = {
  ready: boolean;
  name: string;
  chat?: { id: string; messages: Message[] };
};

const MUTE_KEY = 'companion-muted';

/** 陪伴: talk to a character; it answers with a face and a voice. */
export function CompanionApp() {
  const [state, setState] = useState<State>();
  const [emotion, setEmotion] = useState<Emotion>('neutral');
  const [mouth, setMouth] = useState(0);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [text, setText] = useState('');
  const [waiting, setWaiting] = useState(false);
  const [notice, setNotice] = useState('');
  const [muted, setMuted] = useState(
    () => localStorage.getItem(MUTE_KEY) === '1'
  );
  const stopSpeech = useRef<() => void>(() => {});
  const stage = useRef<HTMLDivElement>(null);

  useEffect(() => {
    document.title = '陪伴';
    fetchJson<State>('/api/companion', { cache: 'no-store' })
      .then(setState)
      .catch((reason) => setNotice(errorText(reason)));
    return () => stopSpeech.current();
  }, []);

  const last = state?.chat?.messages.at(-1);
  const line =
    notice ||
    (last?.role === 'assistant'
      ? last.error
        ? `（${last.error}）`
        : last.content
      : state && !state.ready
        ? '私人 AI 還沒設定：到筆記的設定 › AI 設定私人模型。'
        : `嗨，我是${state?.name ?? '若葉'}。`);

  const send = async (payload: { text?: string; touch?: TouchPart }) => {
    if (waiting) return;
    stopSpeech.current();
    setWaiting(true);
    setNotice('');
    setEmotion('thinking');
    try {
      const data = await fetchJson<{
        chat: NonNullable<State['chat']>;
        emotion: Emotion;
      }>('/api/companion/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chatId: state?.chat?.id, ...payload }),
      });
      setState((current) => current && { ...current, chat: data.chat });
      const reply = data.chat.messages.at(-1);
      if (reply?.error) {
        setEmotion('sad');
      } else {
        setEmotion(data.emotion);
        stopSpeech.current = speak(reply?.content ?? '', {
          muted,
          onMouth: setMouth,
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
    setLook({
      x: clamp(((clientX - box.left) / box.width) * 2 - 1),
      y: clamp(((clientY - box.top) / box.height) * 2 - 1),
    });
  };

  return (
    <main className="companion-app">
      <header className="companion-bar">
        <a href="/app" className="companion-back">
          <ChevronLeft size={22} aria-hidden="true" />
          App
        </a>
        <h1>{state?.name ?? '陪伴'}</h1>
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
      </header>
      <div
        className="companion-stage"
        ref={stage}
        onPointerMove={(event) => follow(event.clientX, event.clientY)}
        onPointerLeave={() => setLook({ x: 0, y: 0 })}
      >
        <Avatar2D
          emotion={emotion}
          mouth={mouth}
          look={look}
          onTouch={(part) => void send({ touch: part })}
        />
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
          disabled={waiting || !text.trim()}
        >
          <Send size={20} />
        </button>
      </form>
    </main>
  );
}
