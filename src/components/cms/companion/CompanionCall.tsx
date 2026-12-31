import { PhoneOff, Send, Volume2, VolumeX } from 'lucide-react';
import { type FormEvent, useEffect, useRef, useState } from 'react';
import { Avatar2D, type Emotion, type TouchPart } from './Avatar2D';
import type { Companion } from './companion-types';

function clock(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

/**
 * Call mode: her face full screen, voice on, subtitles, touch. Hanging up
 * goes back to the thread, where the call shows as one item.
 */
export function CompanionCall({
  companion,
  emotion,
  mouth,
  line,
  streamed,
  scene,
  waiting,
  muted,
  onMute,
  onSay,
  onHangUp,
}: {
  companion: Companion;
  emotion: Emotion;
  mouth: number;
  line: string;
  /** Her reply is coming in; show it instead of the dots. */
  streamed?: boolean;
  /** Where the talk is, drawn behind her (from the reply's [場景：…]). */
  scene?: string;
  waiting: boolean;
  muted: boolean;
  onMute: () => void;
  onSay: (payload: { text?: string; touch?: TouchPart }) => void;
  onHangUp: () => void;
}) {
  const [text, setText] = useState('');
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [seconds, setSeconds] = useState(0);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const started = Date.now();
    const timer = window.setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      1000
    );
    return () => window.clearInterval(timer);
  }, []);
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
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const said = text.trim();
    if (!said || waiting) return;
    setText('');
    onSay({ text: said });
  };
  return (
    <section
      className="companion-call"
      aria-label={`和${companion.name}通話中`}
    >
      <header className="companion-call-head">
        <h1>{companion.name}</h1>
        <span className="companion-call-clock" role="timer">
          {clock(seconds)}
        </span>
      </header>
      <div
        className="companion-stage"
        data-scene={scene}
        ref={stage}
        onPointerMove={(event) => follow(event.clientX, event.clientY)}
        onPointerLeave={() => setGaze({ x: 0, y: 0 })}
      >
        <Avatar2D
          emotion={emotion}
          mouth={mouth}
          gaze={gaze}
          appearance={companion.look}
          onTouch={(part) => !waiting && onSay({ touch: part })}
        />
      </div>
      <p className="companion-line" aria-live="polite">
        {waiting && !streamed ? '……' : line}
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
      <div className="companion-call-controls">
        <button
          type="button"
          className="companion-round-button"
          aria-label={muted ? '開啟聲音' : '關閉聲音'}
          aria-pressed={!muted}
          onClick={onMute}
        >
          {muted ? <VolumeX size={24} /> : <Volume2 size={24} />}
        </button>
        <button
          type="button"
          className="companion-round-button companion-hang-up"
          aria-label="掛斷"
          onClick={onHangUp}
        >
          <PhoneOff size={26} />
        </button>
      </div>
    </section>
  );
}
