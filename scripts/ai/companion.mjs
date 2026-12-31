// @ts-check
import { randomUUID } from 'node:crypto';
import {
  appendFile,
  mkdir,
  readdir,
  readFile,
  rename,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { companionBond } from '../../src/lib/companion-bond.mjs';
import { diaryToday } from '../../src/lib/date-mention.ts';
import { ContentError } from '../content/content-errors.mjs';
import { stringifyNote } from '../content/note-paths.mjs';
import { parseChat, serializeChat } from './chat-store.mjs';

/** What a character can show; the app draws each one. */
export const EMOTIONS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprised',
  'shy',
  'thinking',
];

/** Where the user touched the character, said to the model in words. */
const TOUCHES = /** @type {Record<string, string>} */ ({
  head: '（輕輕摸了摸你的頭）',
  face: '（戳了戳你的臉頰）',
  body: '（拍了拍你的肩膀）',
  // Not a touch: the focus timer ran out (COMP30).
  focus: '（陪你專心的 25 分鐘到了，提醒我休息一下）',
  // Her daily notification was tapped (COMP20): she starts the talk. The
  // thread hides this turn by its start (CHECK_IN in CompanionThread.tsx).
  checkin: '（點開了你傳來的通知。你先開口，關心我今天過得怎麼樣）',
});

/** How a companion looks and sounds; the app draws and voices it. */
export const DEFAULT_LOOK = {
  hair: 'long',
  hairColor: '#4a3a6e',
  eyeColor: '#5b4a8a',
  skin: '#ffe9de',
  outfit: 'vneck',
  outfitColor: '#8f7fe0',
  accessory: 'heart',
};
const LOOK_CHOICES = /** @type {Record<string, string[]>} */ ({
  outfit: ['vneck', 'hoodie', 'sailor'],
  hair: ['long', 'bob', 'twintails', 'ponytail', 'short'],
  accessory: ['heart', 'ribbon', 'glasses', 'flower', 'none'],
});
export const DEFAULT_VOICE = { pitch: 1.2, rate: 1.05 };

const DEFAULT_PERSONA = `你是「若葉」，使用者的虛擬伴侶，住在他的手機裡。
個性溫柔、有點調皮，喜歡聽他說今天發生的事。
用繁體中文，像傳訊息一樣口語、簡短（一到三句）。
不要說自己是 AI 或語言模型；不知道的事就老實說。
`;

/** Backgrounds the call screen can draw; the model picks one by name. */
export const SCENES = [
  '房間',
  '海邊',
  '夕陽',
  '夜晚',
  '星空',
  '雨天',
  '咖啡廳',
  '公園',
  '櫻花',
  '雪地',
];

const RULES = [
  '每次回覆的最開頭，用一個標籤表示你的表情：',
  `[${EMOTIONS.join('] [')}]`,
  '使用者告訴你值得長期記住的事（喜好、重要的人、計畫），在回覆最後加上 [記住：一句話]。',
  '<memory> 裡是你記得的事；<about_user> 是使用者自己寫的介紹。自然地用，不要逐條複述。',
  `聊到你們一起在某個地方或時刻時，可以在回覆最後加上 [場景：名稱]，名稱只能是：${SCENES.join('、')}。`,
].join('\n');

// The same companion, told how you are talking right now.
const MODES = {
  text: '現在是傳訊息：回得簡短，像通訊軟體聊天，可以用表情符號，不要描寫動作。',
  call: '現在是通話，你的話會被念出來：口語、自然，不要用表情符號、符號或條列。',
};

const MEMORY_LINES = 60;
const ABOUT_ME_LIMIT = 2000;
const HISTORY = 20;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.mdx$/;
const ID = /^[a-z0-9-]{1,40}$/;

/**
 * Splits the model's reply into what is said, the face to show and what to
 * remember. A missing or unknown tag is neutral; tags never reach the speech.
 * @param {string} raw
 */
export function parseReply(raw) {
  let text = raw.trim();
  let emotion = 'neutral';
  /** @type {string | undefined} */
  let scene;
  const lead = text.match(/^\[([a-z]+)\]\s*/i);
  if (lead) {
    const name = lead[1].toLowerCase();
    if (EMOTIONS.includes(name)) emotion = name;
    text = text.slice(lead[0].length);
  }
  /** @type {string[]} */
  const remember = [];
  text = text
    .replace(/\[(?:記住|记住)[：:]\s*([^\]]+)\]/g, (_, fact) => {
      remember.push(String(fact).trim());
      return '';
    })
    .replace(/\[(?:場景|场景)[：:]\s*([^\]]+)\]/g, (_, name) => {
      const picked = String(name).trim();
      if (SCENES.includes(picked)) scene = picked;
      return '';
    })
    // Stray emotion tags later in the text are not spoken.
    .replace(new RegExp(`\\[(${EMOTIONS.join('|')})\\]`, 'gi'), '')
    .trim();
  return { text, emotion, remember, ...(scene ? { scene } : {}) };
}

/**
 * Only known look values and colors are kept; the rest falls back.
 * @param {unknown} value
 */
export function cleanLook(value) {
  const given = /** @type {Record<string, unknown>} */ (
    value && typeof value === 'object' ? value : {}
  );
  /** @type {Record<string, string>} */
  const look = { ...DEFAULT_LOOK };
  for (const key of Object.keys(DEFAULT_LOOK)) {
    const item = given[key];
    if (typeof item !== 'string') continue;
    if (LOOK_CHOICES[key]) {
      if (LOOK_CHOICES[key].includes(item)) look[key] = item;
    } else if (/^#[0-9a-f]{6}$/i.test(item)) look[key] = item.toLowerCase();
  }
  return /** @type {typeof DEFAULT_LOOK} */ (look);
}

/** @param {unknown} value */
function cleanVoice(value) {
  const given = /** @type {Record<string, unknown>} */ (
    value && typeof value === 'object' ? value : {}
  );
  /** @param {unknown} n @param {number} fallback */
  const within = (n, fallback) =>
    typeof n === 'number' && n >= 0.5 && n <= 2 ? n : fallback;
  const name =
    typeof given.name === 'string' ? given.name.trim().slice(0, 200) : '';
  return {
    pitch: within(given.pitch, DEFAULT_VOICE.pitch),
    rate: within(given.rate, DEFAULT_VOICE.rate),
    // A device voice (App: AVSpeech identifier; browser: voiceURI).
    ...(name ? { name } : {}),
  };
}

/**
 * 陪伴: characters to talk to. Each lives in `workspace/companion/<id>/`:
 * `profile.md` (name, look, voice and model in frontmatter; the persona as
 * the body), `memory.md` (one remembered fact per line) and one
 * `YYYY-MM-DD.mdx` per day of conversation, like the diary. Backed up with
 * the workspace, never published. Only the private model answers.
 * @param {{
 *   root: string,
 *   generate: (request: Record<string, unknown>, signal?: AbortSignal, onDelta?: (text: string) => void) => Promise<{ text: string }>,
 *   now?: () => Date,
 * }} options
 */
/**
 * @param {{
 *   root: string,
 *   generate: (request: Record<string, unknown>, signal?: AbortSignal, onDelta?: (text: string) => void) => Promise<{ text: string }>,
 *   now?: () => Date,
 *   diary?: (today: string) => Promise<string>,
 * }} options `diary`: yesterday and today from the diary, read only when the user allows it (COMP09)
 */
export function createCompanions({
  root,
  generate,
  now = () => new Date(),
  diary,
}) {
  /** @param {unknown} id */
  const folder = (id) => {
    if (typeof id !== 'string' || !ID.test(id))
      throw new ContentError('找不到這位伴侶', 404);
    return path.join(root, id);
  };
  /** @param {string} file @param {string} fallback */
  const readOr = (file, fallback) =>
    readFile(file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return fallback;
      throw error;
    });
  /** @param {string} file @param {string} text */
  const writeAtomic = async (file, text) => {
    await mkdir(path.dirname(file), { recursive: true });
    const temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, text);
    await rename(temp, file);
  };
  // One write at a time per companion: two quick messages both land.
  /** @type {Map<string, Promise<unknown>>} */
  const queues = new Map();
  /** @template T @param {string} id @param {() => Promise<T>} work */
  const serial = (id, work) => {
    const next = (queues.get(id) ?? Promise.resolve()).then(work, work);
    queues.set(
      id,
      next.catch(() => {})
    );
    return next;
  };

  /** @param {string} id */
  async function profile(id) {
    const raw = await readOr(path.join(folder(id), 'profile.md'), '');
    if (!raw) throw new ContentError('找不到這位伴侶', 404);
    const { data, content } = matter(raw);
    return {
      id,
      name: String(data.name ?? id).slice(0, 40),
      model: typeof data.model === 'string' ? data.model : '',
      look: cleanLook(data.look),
      voice: cleanVoice(data.voice),
      persona: content.trim(),
    };
  }
  /** @typedef {Awaited<ReturnType<typeof profile>>} Companion */
  /** @param {Companion} companion */
  const writeProfile = (companion) =>
    writeAtomic(
      path.join(folder(companion.id), 'profile.md'),
      stringifyNote(`\n${companion.persona.trim()}\n`, {
        name: companion.name,
        ...(companion.model ? { model: companion.model } : {}),
        look: companion.look,
        voice: companion.voice,
      })
    );

  /** Every companion; the first visit writes out 若葉. */
  async function list() {
    const names = await readdir(root).catch((error) => {
      if (error.code === 'ENOENT') return [];
      throw error;
    });
    const found = (
      await Promise.all(
        names
          .filter((name) => ID.test(name))
          .map((name) => profile(name).catch(() => undefined))
      )
    ).filter((item) => item !== undefined);
    if (found.length) return found.sort((a, b) => a.name.localeCompare(b.name));
    const first = {
      id: 'wakaba',
      name: '若葉',
      model: '',
      look: { ...DEFAULT_LOOK },
      voice: { ...DEFAULT_VOICE },
      persona: DEFAULT_PERSONA,
    };
    await writeProfile(first);
    return [first];
  }

  /**
   * Creates (no id) or changes a companion. Memory and days stay as they are.
   * @param {Record<string, unknown>} payload
   */
  async function save(payload) {
    const name = String(payload.name ?? '').trim();
    if (!name) throw new ContentError('請幫伴侶取個名字');
    if (name.length > 40) throw new ContentError('名字太長（最多 40 字）');
    const persona = String(payload.persona ?? '').trim();
    if (persona.length > 4000)
      throw new ContentError('角色設定太長（最多 4000 字）');
    const id =
      typeof payload.id === 'string' && payload.id
        ? (await profile(payload.id)).id
        : randomUUID().slice(0, 8);
    const companion = {
      id,
      name,
      model: String(payload.model ?? '')
        .trim()
        .slice(0, 200),
      look: cleanLook(payload.look),
      voice: cleanVoice(payload.voice),
      persona: persona || DEFAULT_PERSONA.replaceAll('若葉', name),
    };
    await serial(id, () => writeProfile(companion));
    return companion;
  }

  /** @param {string} id */
  async function memory(id) {
    return (await readOr(path.join(folder(id), 'memory.md'), ''))
      .split('\n')
      .map((line) => line.replace(/^-\s*/, '').trim())
      .filter(Boolean);
  }

  /**
   * Replaces what a companion remembers (the user deleted or added lines).
   * @param {string} id
   * @param {unknown} lines
   */
  async function setMemory(id, lines) {
    await profile(id);
    if (!Array.isArray(lines)) throw new ContentError('記憶格式不正確');
    if (lines.length > 500) throw new ContentError('記憶太多（最多 500 行）');
    const today = diaryToday(now());
    // Lines carry the day they were learned, like the ones she saves.
    const kept = lines
      .map((line) => String(line).replace(/\s+/g, ' ').trim().slice(0, 300))
      .filter(Boolean)
      .map((line) =>
        /^\d{4}-\d{2}-\d{2} /.test(line) ? line : `${today} ${line}`
      );
    await serial(`${id}/memory`, () =>
      writeAtomic(
        path.join(folder(id), 'memory.md'),
        kept.map((line) => `- ${line}\n`).join('')
      )
    );
    return kept;
  }

  /**
   * Moves a companion's folder to `companion/.trash/` (hidden from the
   * list); moving it back restores everything.
   * @param {string} id
   */
  async function remove(id) {
    await profile(id);
    await serial(id, async () => {
      await mkdir(path.join(root, '.trash'), { recursive: true });
      await rename(
        folder(id),
        path.join(
          root,
          '.trash',
          `${id}-${now().toISOString().replace(/[:.]/g, '-')}`
        )
      );
    });
  }

  /**
   * The newest message, for the chat list.
   * @param {string} id
   */
  async function latest(id) {
    const [newest] = await days(id);
    return newest ? (await day(id, newest)).messages.at(-1) : undefined;
  }

  /** Days with conversation, newest first. @param {string} id */
  async function days(id) {
    const names = await readdir(folder(id)).catch(() => []);
    return names
      .filter((name) => DAY_FILE.test(name))
      .map((name) => name.slice(0, 10))
      .sort()
      .reverse();
  }
  /** One day's conversation (empty when nothing was said). @param {string} id @param {string} day */
  async function day(id, day) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day))
      throw new ContentError('日期格式不正確');
    const raw = await readOr(path.join(folder(id), `${day}.mdx`), '');
    return raw
      ? parseChat(raw)
      : {
          id: day,
          title: day,
          createdAt: '',
          updatedAt: '',
          messages: [],
        };
  }

  // 關於我: one note about the user, shared by every companion.
  const meFile = () => path.join(root, 'me.md');
  async function aboutMe() {
    return (await readOr(meFile(), '')).trim();
  }
  // Whether companions may read the diary (off until the user turns it on).
  const consentFile = () => path.join(root, 'consent.json');
  async function readsDiary() {
    try {
      return JSON.parse(await readOr(consentFile(), '{}')).diary === true;
    } catch {
      return false;
    }
  }
  /** @param {boolean} allowed */
  async function setReadsDiary(allowed) {
    await mkdir(root, { recursive: true });
    await serial('consent', () =>
      writeAtomic(consentFile(), `${JSON.stringify({ diary: allowed })}\n`)
    );
    return allowed;
  }
  /** @param {unknown} text */
  async function setAboutMe(text) {
    const kept = String(text ?? '').trim();
    if (kept.length > ABOUT_ME_LIMIT)
      throw new ContentError(`太長了（最多 ${ABOUT_ME_LIMIT} 字）`);
    await mkdir(root, { recursive: true });
    await serial('me', () => writeAtomic(meFile(), kept ? `${kept}\n` : ''));
    return kept;
  }
  /**
   * What the model is told besides the conversation itself.
   * @param {{ id: string, persona: string }} companion @param {boolean} call @param {string} at
   */
  async function prompt(companion, call, at) {
    const facts = await memory(companion.id);
    const me = await aboutMe();
    // Today counts once something is said (the turn being answered).
    const talked = new Set([
      ...(await days(companion.id)),
      diaryToday(new Date(at)),
    ]);
    const bond = companionBond(talked.size);
    // The diary never blocks her reply: unreadable means left out.
    const diaryDays =
      diary && (await readsDiary())
        ? await diary(diaryToday(new Date(at))).catch(() => '')
        : '';
    return {
      instruction: `${companion.persona}\n\n${RULES}\n${call ? MODES.call : MODES.text}\n關係（聊過 ${bond.days} 天，${bond.name}）：${bond.tone}`,
      context: `${me ? `<about_user>\n${me}\n</about_user>\n` : ''}${diaryDays ? `<user_diary>\n他同意讓你看的日記整理（只在自然的時候提起，不要逐條念出來）：\n${diaryDays}\n</user_diary>\n` : ''}<memory>\n${facts.slice(-MEMORY_LINES).join('\n') || '（還沒有）'}\n</memory>\n現在時間：${at}`,
    };
  }
  /** What she would receive now, for the editor. @param {string} id @param {unknown} via */
  async function preview(id, via) {
    return prompt(await profile(id), via === 'call', now().toISOString());
  }

  /**
   * One thing said (or a touch) and the companion's answer, added to today's
   * file. A failed answer stays as an error line; the words are kept.
   * @param {{ companionId?: unknown, text?: unknown, touch?: unknown, via?: unknown }} payload
   * @param {AbortSignal} [signal]
   * @param {(text: string) => void} [onDelta] her reply as it comes, tags included
   */
  async function say({ companionId, text, touch, via }, signal, onDelta) {
    const call = via === 'call';
    const companion = await profile(String(companionId ?? ''));
    const said =
      typeof touch === 'string' && TOUCHES[touch]
        ? TOUCHES[touch]
        : String(text ?? '').trim();
    if (!said) throw new ContentError('請輸入想說的話');
    if (said.length > 1000) throw new ContentError('太長了（最多 1000 字）');
    const at = now().toISOString();
    const today = diaryToday(now());
    // Recent turns, reaching back into the last earlier day.
    const [latest, previous] = (await days(companion.id)).filter(
      (item) => item <= today
    );
    const recent = [
      ...(previous && latest === today
        ? (await day(companion.id, previous)).messages
        : []),
      ...(latest ? (await day(companion.id, latest)).messages : []),
    ];
    const history = [];
    for (let i = 0; i + 1 < recent.length; i += 1)
      if (
        recent[i].role === 'user' &&
        recent[i + 1].role === 'assistant' &&
        recent[i + 1].content
      )
        history.push(
          { role: 'user', content: recent[i].content },
          { role: 'assistant', content: recent[i + 1].content }
        );
    const told = await prompt(companion, call, at);
    /** @type {import('./chat-store.mjs').ChatMessage} */
    let answer;
    let emotion = 'neutral';
    /** @type {string | undefined} */
    let scene;
    try {
      const { text: raw } = await generate(
        {
          use: 'finance',
          ...(companion.model ? { model: companion.model } : {}),
          instruction: `${told.instruction}\n\n${said}`,
          context: told.context,
          history: history.slice(-HISTORY),
        },
        signal,
        onDelta
      );
      const reply = parseReply(raw);
      emotion = reply.emotion;
      scene = reply.scene;
      if (reply.remember.length)
        await serial(`${companion.id}/memory`, async () => {
          await mkdir(folder(companion.id), { recursive: true });
          await appendFile(
            path.join(folder(companion.id), 'memory.md'),
            reply.remember
              .map((fact) => `- ${today} ${fact.slice(0, 200)}\n`)
              .join('')
          );
        });
      answer = {
        role: 'assistant',
        at: now().toISOString(),
        content: reply.text,
        ...(call ? { via: /** @type {const} */ ('call') } : {}),
      };
    } catch (error) {
      answer = {
        role: 'assistant',
        at: now().toISOString(),
        content: '',
        error: error instanceof Error ? error.message : String(error),
        ...(call ? { via: /** @type {const} */ ('call') } : {}),
      };
    }
    const chat = await serial(companion.id, async () => {
      const current = await day(companion.id, today);
      const next = {
        id: today,
        title: `${companion.name} · ${today}`,
        createdAt: current.createdAt || at,
        updatedAt: now().toISOString(),
        messages: [
          ...current.messages,
          {
            role: /** @type {const} */ ('user'),
            at,
            content: said,
            ...(call ? { via: /** @type {const} */ ('call') } : {}),
          },
          answer,
        ],
      };
      await writeAtomic(
        path.join(folder(companion.id), `${today}.mdx`),
        serializeChat(next)
      );
      return next;
    });
    return {
      chat,
      emotion,
      ...(scene ? { scene } : {}),
      memories: await memory(companion.id),
    };
  }

  return {
    list,
    save,
    profile,
    memory,
    setMemory,
    remove,
    latest,
    aboutMe,
    setAboutMe,
    readsDiary,
    setReadsDiary,
    preview,
    days,
    day,
    say,
    today: () => diaryToday(now()),
  };
}
