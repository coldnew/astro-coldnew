import '../../../styles/companion.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { companionBond } from '../../../lib/companion-bond.mjs';
import { errorText, fetchJson } from '../request-utils';
import type { Action, Emotion, TouchPart, Viseme } from './Avatar2D';
import { CompanionCall } from './CompanionCall';
import { CompanionCheckIn } from './CompanionCheckIn';
import { CompanionEditor } from './CompanionEditor';
import { CompanionList } from './CompanionList';
import { CompanionMemories } from './CompanionMemories';
import { CompanionThread, STARTERS } from './CompanionThread';
import { companionGreeting } from './companion-greeting';
import { sentenceEnd, speak } from './companion-speech';
import type {
  CompanionChat,
  CompanionDay,
  CompanionState,
} from './companion-types';

const MUTE_KEY = 'companion-muted';
const CURRENT_KEY = 'companion-current';
const SCREEN_KEY = 'companion-screen';
const SCENE_KEY = 'companion-scenes';
// 陪我專心一下: a 25-minute timer; she says when it is over (COMP30).
const FOCUS_KEY = 'companion-focus';
const FOCUS_MINUTES = 25;
type Focus = { id: string; end: number };
type SayResult = {
  chat: CompanionChat;
  emotion: Emotion;
  intensity?: number;
  scene?: string;
  action?: Action;
  memories: string[];
};
// Her words so far, without [表情] or [記住：…] tags, even half-written ones.
const visible = (raw: string) =>
  raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\[[^\]]*$/, '')
    .trim();

/** /api/companion/say as a stream: pieces of her reply, then the result. */
async function sayStreamed(
  body: Record<string, unknown>,
  onText: (raw: string) => void
): Promise<SayResult> {
  // In the App the same lines also come early through the native relay.
  const relay = Math.random().toString(36).slice(2);
  let consumed = 0;
  let raw = '';
  let result: SayResult | undefined;
  let failure = '';
  const feed = (full: string) => {
    const end = full.lastIndexOf('\n') + 1;
    if (end <= consumed) return;
    for (const line of full.slice(consumed, end).split('\n')) {
      if (!line.trim()) continue;
      const event = JSON.parse(line) as {
        delta?: string;
        done?: SayResult;
        error?: string;
      };
      if (event.error) failure = event.error;
      if (event.done) result = event.done;
      if (event.delta) {
        raw += event.delta;
        onText(raw);
      }
    }
    consumed = end;
  };
  let relayed = '';
  const onRelay = (event: Event) => {
    const { id, text } = (event as CustomEvent<{ id: string; text: string }>)
      .detail;
    if (id !== relay) return;
    relayed += text;
    feed(relayed);
  };
  window.addEventListener('app-stream', onRelay);
  try {
    const response = await fetch('/api/companion/say', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Stream-Relay': relay },
      body: JSON.stringify({ ...body, stream: true }),
    });
    if (!response.ok || !response.body)
      throw new Error(
        (
          (await response.json().catch(() => null)) as {
            error?: string;
          } | null
        )?.error ?? `伺服器回應 ${response.status}`
      );
    // A server without streaming answers with the whole result at once.
    if (!response.headers.get('content-type')?.includes('ndjson'))
      return (await response.json()) as SayResult;
    const reader = response.body
      .pipeThrough(new TextDecoderStream())
      .getReader();
    let read = '';
    while (!result && !failure) {
      const { done, value } = await reader.read();
      if (done) break;
      read += value;
      feed(read);
    }
    if (failure) throw new Error(failure);
    if (result) return result;
    throw new Error('回覆中斷了');
  } finally {
    window.removeEventListener('app-stream', onRelay);
  }
}
const FOCUS_STARTER = STARTERS[2];
type Screen = 'list' | 'thread' | 'call';

const offline = (reason: unknown) =>
  reason instanceof TypeError
    ? '連不到伺服器，連線後再聊。'
    : errorText(reason);

/** The days loaded into a thread, oldest first, and what else there is. */
type Thread = {
  id: string;
  chats: CompanionChat[];
  days: string[];
  memories: string[];
};

/**
 * 陪伴, like a messaging app: a list of companions, a quiet text thread with
 * each, and a call that shows her face and speaks. Every day of talk is one
 * MDX file per companion, like the diary.
 */
export function CompanionApp() {
  const [state, setState] = useState<CompanionState>();
  const [currentId, setCurrentId] = useState(
    () => localStorage.getItem(CURRENT_KEY) ?? ''
  );
  const [screen, setScreen] = useState<Screen>(() => {
    const saved = localStorage.getItem(SCREEN_KEY);
    return saved === 'list' || saved === 'call' ? saved : 'thread';
  });
  const [thread, setThread] = useState<Thread>();
  const [emotion, setEmotion] = useState<Emotion>('neutral');
  const [intensity, setIntensity] = useState(1);
  const [action, setAction] = useState<Action>();
  const actionTimer = useRef(0);
  const [mouth, setMouth] = useState(0);
  const [shape, setShape] = useState<Viseme>('aa');
  const [pending, setPending] = useState('');
  // Her reply while it is still coming in.
  const [streamed, setStreamed] = useState('');
  // The last scene per companion, so a call opens where you left off.
  const [scenes, setScenes] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SCENE_KEY) ?? '{}');
    } catch {
      return {};
    }
  });
  const [focus, setFocusState] = useState<Focus | undefined>(() => {
    try {
      return JSON.parse(localStorage.getItem(FOCUS_KEY) ?? 'null') ?? undefined;
    } catch {
      return undefined;
    }
  });
  const setFocus = (next?: Focus) => {
    setFocusState(next);
    if (next) localStorage.setItem(FOCUS_KEY, JSON.stringify(next));
    else localStorage.removeItem(FOCUS_KEY);
  };
  const [clock, setClock] = useState(() => Date.now());
  const [waiting, setWaiting] = useState(false);
  // Texts typed while she is replying, sent one by one afterwards.
  const [queued, setQueued] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<'new' | 'current'>();
  const [muted, setMuted] = useState(
    () => localStorage.getItem(MUTE_KEY) === '1'
  );
  const stopSpeech = useRef<() => void>(() => {});
  const speaking = useRef(0);
  const quietCount = useRef(0);
  const [speechDone, setSpeechDone] = useState(0);
  const [hearing, setHearing] = useState(false);

  const current =
    state?.companions.find((item) => item.id === currentId) ??
    state?.companions[0];
  const today = state?.today ?? '';

  useEffect(() => {
    document.title = '陪伴';
    fetchJson<CompanionState>('/api/companion', { cache: 'no-store' })
      .then(setState)
      .catch((reason) => setNotice(offline(reason)));
    return () => stopSpeech.current();
  }, []);
  // iOS pans the page up for the keyboard; pin the app to what is visible.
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

  const go = (next: Screen) => {
    stopSpeech.current();
    setScreen(next);
    localStorage.setItem(SCREEN_KEY, next);
  };

  // Only today is loaded at first; earlier days on request.
  const currentKey = current?.id;
  useEffect(() => {
    if (!currentKey || !today) return;
    setQueued([]);
    setEmotion('neutral');
    setIntensity(0);
    setThread(undefined);
    fetchJson<CompanionDay>(
      `/api/companion/day?id=${encodeURIComponent(currentKey)}&day=${today}`,
      { cache: 'no-store' }
    )
      .then((data) =>
        setThread({
          id: currentKey,
          chats: [data.chat],
          days: data.days,
          memories: data.memories,
        })
      )
      .catch((reason) => setNotice(offline(reason)));
  }, [currentKey, today]);
  const oldest = thread?.chats[0]?.id || today;
  const earlier = thread?.days.find((day) => day < oldest);
  const loadEarlier = async () => {
    if (!thread || !earlier) return;
    try {
      const data = await fetchJson<CompanionDay>(
        `/api/companion/day?id=${encodeURIComponent(thread.id)}&day=${earlier}`,
        { cache: 'no-store' }
      );
      setThread((old) =>
        old?.id === thread.id
          ? { ...old, chats: [data.chat, ...old.chats] }
          : old
      );
    } catch (reason) {
      setNotice(offline(reason));
    }
  };

  const todays =
    thread?.chats.find((chat) => chat.id === today)?.messages ?? [];
  // Worked out when the thread loads, not on every render.
  // biome-ignore lint/correctness/useExhaustiveDependencies: the thread loading is the trigger.
  const greeting = useMemo(
    () =>
      current && today && thread
        ? companionGreeting({
            name: current.name,
            now: new Date(),
            today,
            days: thread.days,
            lastAt: todays.at(-1)?.at,
          })
        : '',
    [current?.name, today, thread?.id, thread?.days]
  );
  const notReady =
    state && !state.ready
      ? '私人 AI 還沒設定：到筆記的設定 › AI 設定私人模型。'
      : '';
  const last = todays.at(-1);
  const callLine =
    notice ||
    notReady ||
    (last?.role === 'assistant' && last.via === 'call'
      ? last.error
        ? `（${last.error}）`
        : last.content
      : greeting || `嗨，我是${current?.name ?? '……'}。`);

  const send = async (
    payload: {
      text?: string;
      touch?: TouchPart | 'focus' | 'checkin' | 'quiet';
    },
    via: 'text' | 'call'
  ) => {
    if (waiting || !current) return;
    if (payload.touch !== 'quiet') quietCount.current = 0;
    stopSpeech.current();
    setWaiting(true);
    setNotice('');
    setPending(payload.text ?? '');
    setEmotion('thinking');
    setIntensity(1);
    // On a call each sentence is spoken as soon as it has arrived.
    const voice = {
      muted,
      onMouth: (open: number, next?: Viseme) => {
        setMouth(open);
        setShape(next ?? 'aa');
      },
      ...current.voice,
      queue: true,
      tts: Boolean(state?.tts),
    };
    const stops: (() => void)[] = [];
    let spoken = 0;
    let interrupted = false;
    stopSpeech.current = () => {
      interrupted = true;
      for (const stop of stops.splice(0)) stop();
    };
    const say = (text: string) => {
      if (via !== 'call' || interrupted || !text.trim()) return;
      speaking.current += 1;
      stops.push(
        speak(text, {
          ...voice,
          onEnd: () => {
            speaking.current = Math.max(0, speaking.current - 1);
            setSpeechDone((count) => count + 1);
          },
        })
      );
    };
    try {
      const data = await sayStreamed(
        { companionId: current.id, ...payload, via },
        (raw) => {
          const words = visible(raw);
          setStreamed(words);
          const end = sentenceEnd(words, spoken);
          say(words.slice(spoken, end));
          spoken = end;
        }
      );
      const date = data.chat.id;
      setThread((old) =>
        old && old.id === current.id
          ? {
              ...old,
              chats: [
                ...old.chats.filter((chat) => chat.id !== date),
                data.chat,
              ],
              days: old.days.includes(date) ? old.days : [date, ...old.days],
              memories: data.memories,
            }
          : old
      );
      const reply = data.chat.messages.at(-1);
      if (data.scene) {
        const next = { ...scenes, [current.id]: data.scene };
        setScenes(next);
        localStorage.setItem(SCENE_KEY, JSON.stringify(next));
      }
      setState(
        (old) =>
          old && {
            ...old,
            companions: old.companions.map((item) =>
              item.id === current.id ? { ...item, last: reply } : item
            ),
          }
      );
      if (reply?.error) {
        setEmotion('sad');
        setIntensity(1);
      } else {
        if (payload.text === FOCUS_STARTER)
          setFocus({
            id: current.id,
            end: Date.now() + FOCUS_MINUTES * 60_000,
          });
        setEmotion(data.emotion);
        setIntensity(data.intensity ?? 1);
        window.clearTimeout(actionTimer.current);
        setAction(data.action);
        if (data.action)
          actionTimer.current = window.setTimeout(
            () => setAction(undefined),
            1600
          );
        // Only a call speaks; the thread stays quiet. What is left unsaid now.
        say((reply?.content ?? '').slice(spoken));
      }
    } catch (reason) {
      setEmotion('sad');
      setIntensity(1);
      setNotice(offline(reason));
      setQueued([]);
    } finally {
      setPending('');
      setStreamed('');
      setWaiting(false);
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: runs when a reply ends or a text is queued.
  useEffect(() => {
    if (waiting || !queued.length) return;
    const [next, ...rest] = queued;
    setQueued(rest);
    void send({ text: next }, 'text');
  }, [waiting, queued]);

  useEffect(() => {
    if (!focus) return;
    const tick = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(tick);
  }, [focus]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: fires once when the timer runs out.
  useEffect(() => {
    if (!focus || clock < focus.end || waiting || current?.id !== focus.id)
      return;
    setFocus(undefined);
    void send({ touch: 'focus' }, 'text');
  }, [clock, focus, waiting, current?.id]);

  // Opened from her daily notification: her thread, and she starts (COMP20).
  const [checkIn, setCheckIn] = useState(() =>
    new URLSearchParams(location.search).get('checkin')
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: steps forward as the companion and thread load.
  useEffect(() => {
    if (!checkIn) return;
    history.replaceState(null, '', location.pathname);
    if (!state) return;
    if (!state.companions.some((item) => item.id === checkIn)) {
      setCheckIn(null);
      return;
    }
    if (current?.id !== checkIn) {
      open(checkIn);
      return;
    }
    if (thread?.id !== checkIn || waiting) return;
    setCheckIn(null);
    go('thread');
    void send({ touch: 'checkin' }, 'text');
  }, [checkIn, state, current?.id, thread?.id, waiting]);

  // COMP36: on a call, after a quiet stretch she may speak first. Off by default.
  // biome-ignore lint/correctness/useExhaustiveDependencies: speechDone restarts the quiet wait after a line ends.
  useEffect(() => {
    if (
      screen !== 'call' ||
      !current?.idleTalk ||
      waiting ||
      hearing ||
      speaking.current > 0
    )
      return;
    if (quietCount.current >= (current.idleLimit ?? 2)) return;
    const delay = (current.idleDelay ?? 20) * 1000;
    const timer = window.setTimeout(() => {
      quietCount.current += 1;
      void send({ touch: 'quiet' }, 'call');
    }, delay);
    return () => window.clearTimeout(timer);
  }, [
    screen,
    current?.idleTalk,
    current?.idleDelay,
    current?.idleLimit,
    waiting,
    hearing,
    speechDone,
  ]);

  const open = (id: string) => {
    localStorage.setItem(CURRENT_KEY, id);
    setCurrentId(id);
    setNotice('');
    go('thread');
  };

  if (editing && state)
    return (
      <main className="companion-app">
        <CompanionEditor
          companion={editing === 'current' ? current : undefined}
          defaultModel={state.defaultModel}
          onCancel={() => setEditing(undefined)}
          onDeleted={(companions) => {
            setState({ ...state, companions });
            setCurrentId(companions[0]?.id ?? '');
            localStorage.setItem(CURRENT_KEY, companions[0]?.id ?? '');
            setEditing(undefined);
            go('list');
          }}
          onSaved={(saved) => {
            void fetchJson<CompanionState>('/api/companion', {
              cache: 'no-store',
            })
              .then(setState)
              .catch(() =>
                setState({
                  ...state,
                  companions: [
                    ...state.companions.filter((item) => item.id !== saved.id),
                    {
                      ...saved,
                      last: state.companions.find(
                        (item) => item.id === saved.id
                      )?.last,
                    },
                  ],
                })
              );
            setEditing(undefined);
            open(saved.id);
          }}
        >
          {editing === 'current' && current && (
            <CompanionCheckIn id={current.id} name={current.name} />
          )}
          {editing === 'current' && current && thread?.id === current.id && (
            <CompanionMemories
              companionId={current.id}
              memories={thread.memories}
              onChange={(memories) =>
                setThread((old) => old && { ...old, memories })
              }
            />
          )}
        </CompanionEditor>
      </main>
    );

  if (screen === 'call' && current)
    return (
      <main className="companion-app">
        <CompanionCall
          companion={current}
          emotion={emotion}
          intensity={intensity}
          action={action}
          mouth={mouth}
          shape={shape}
          line={streamed || callLine}
          streamed={Boolean(streamed)}
          scene={scenes[current.id]}
          waiting={waiting}
          muted={muted}
          onMute={() => {
            setMuted(!muted);
            localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
            if (!muted) stopSpeech.current();
          }}
          onSay={(payload) => void send(payload, 'call')}
          onInterrupt={() => stopSpeech.current()}
          onHearing={setHearing}
          onHangUp={() => {
            quietCount.current = 0;
            setHearing(false);
            setEmotion('neutral');
            setIntensity(0);
            setAction(undefined);
            go('thread');
          }}
        />
      </main>
    );

  return (
    <main className="companion-app" data-screen={screen}>
      <div className="companion-messenger">
        <CompanionList
          companions={state?.companions ?? []}
          currentId={current?.id ?? ''}
          today={today}
          onOpen={open}
          onNew={() => setEditing('new')}
        />
        {current ? (
          <CompanionThread
            companion={current}
            emotion={emotion}
            intensity={intensity}
            today={today}
            chats={thread?.id === current.id ? thread.chats : []}
            bond={
              thread?.id === current.id
                ? companionBond(
                    new Set([...thread.days, ...(todays.length ? [today] : [])])
                      .size
                  )
                : undefined
            }
            hasEarlier={Boolean(earlier)}
            greeting={notReady || greeting}
            pending={pending}
            waiting={waiting}
            notice={notice}
            onEarlier={() => void loadEarlier()}
            queued={queued}
            streamed={streamed}
            focusLeft={
              focus?.id === current.id
                ? Math.max(0, focus.end - clock)
                : undefined
            }
            onStopFocus={() => setFocus(undefined)}
            onSend={(text) =>
              waiting
                ? setQueued((old) => [...old, text])
                : void send({ text }, 'text')
            }
            onCall={() => go('call')}
            onEdit={() => setEditing('current')}
            onBack={() => go('list')}
          />
        ) : (
          <p className="companion-notice" role="alert">
            {notice || '……'}
          </p>
        )}
      </div>
    </main>
  );
}
