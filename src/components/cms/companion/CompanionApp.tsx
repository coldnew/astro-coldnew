import '../../../styles/companion.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { errorText, fetchJson } from '../request-utils';
import type { Emotion, TouchPart } from './Avatar2D';
import { CompanionCall } from './CompanionCall';
import { CompanionEditor } from './CompanionEditor';
import { CompanionList } from './CompanionList';
import { CompanionMemories } from './CompanionMemories';
import { CompanionThread } from './CompanionThread';
import { companionGreeting } from './companion-greeting';
import { speak } from './companion-speech';
import type {
  CompanionChat,
  CompanionDay,
  CompanionState,
} from './companion-types';

const MUTE_KEY = 'companion-muted';
const CURRENT_KEY = 'companion-current';
const SCREEN_KEY = 'companion-screen';
const SCENE_KEY = 'companion-scenes';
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
  const [mouth, setMouth] = useState(0);
  const [pending, setPending] = useState('');
  // The last scene per companion, so a call opens where you left off.
  const [scenes, setScenes] = useState<Record<string, string>>(() => {
    try {
      return JSON.parse(localStorage.getItem(SCENE_KEY) ?? '{}');
    } catch {
      return {};
    }
  });
  const [waiting, setWaiting] = useState(false);
  // Texts typed while she is replying, sent one by one afterwards.
  const [queued, setQueued] = useState<string[]>([]);
  const [notice, setNotice] = useState('');
  const [editing, setEditing] = useState<'new' | 'current'>();
  const [muted, setMuted] = useState(
    () => localStorage.getItem(MUTE_KEY) === '1'
  );
  const stopSpeech = useRef<() => void>(() => {});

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
    payload: { text?: string; touch?: TouchPart },
    via: 'text' | 'call'
  ) => {
    if (waiting || !current) return;
    stopSpeech.current();
    setWaiting(true);
    setNotice('');
    setPending(payload.text ?? '');
    setEmotion('thinking');
    try {
      const data = await fetchJson<{
        chat: CompanionChat;
        emotion: Emotion;
        scene?: string;
        memories: string[];
      }>('/api/companion/say', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ companionId: current.id, ...payload, via }),
      });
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
      } else {
        setEmotion(data.emotion);
        // Only a call speaks; the thread stays quiet.
        if (via === 'call')
          stopSpeech.current = speak(reply?.content ?? '', {
            muted,
            onMouth: setMouth,
            ...current.voice,
          });
      }
    } catch (reason) {
      setEmotion('sad');
      setNotice(offline(reason));
      setQueued([]);
    } finally {
      setPending('');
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
            setState({
              ...state,
              companions: [
                ...state.companions.filter((item) => item.id !== saved.id),
                {
                  ...saved,
                  last: state.companions.find((item) => item.id === saved.id)
                    ?.last,
                },
              ],
            });
            setEditing(undefined);
            open(saved.id);
          }}
        >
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
          mouth={mouth}
          line={callLine}
          scene={scenes[current.id]}
          waiting={waiting}
          muted={muted}
          onMute={() => {
            setMuted(!muted);
            localStorage.setItem(MUTE_KEY, muted ? '0' : '1');
            if (!muted) stopSpeech.current();
          }}
          onSay={(payload) => void send(payload, 'call')}
          onHangUp={() => {
            setEmotion('neutral');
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
            today={today}
            chats={thread?.id === current.id ? thread.chats : []}
            hasEarlier={Boolean(earlier)}
            greeting={notReady || greeting}
            pending={pending}
            waiting={waiting}
            notice={notice}
            onEarlier={() => void loadEarlier()}
            queued={queued}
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
