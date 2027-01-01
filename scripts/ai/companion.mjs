// @ts-check
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import {
  appendFile,
  link,
  lstat,
  mkdir,
  open,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { companionBond } from '../../src/lib/companion-bond.mjs';
import { diaryToday } from '../../src/lib/date-mention.ts';
import { ContentError } from '../content/content-errors.mjs';
import { stringifyNote } from '../content/note-paths.mjs';
import { parseChat, serializeChat } from './chat-store.mjs';

export const MAX_AVATAR_BYTES = 64 * 1024 * 1024;
const MAX_VRM_JSON_BYTES = 8 * 1024 * 1024;

/** @param {Buffer} header @param {number} size */
function validateAvatarHeader(header, size) {
  if (
    header.toString('ascii', 0, 4) !== 'glTF' ||
    header.readUInt32LE(4) !== 2 ||
    header.readUInt32LE(8) !== size
  )
    throw new ContentError('角色檔案格式錯誤');
}

/** @param {import('node:fs/promises').FileHandle} handle @param {number} size */
async function validateVrm(handle, size) {
  const header = Buffer.alloc(20);
  await handle.read(header, 0, header.length, 0);
  validateAvatarHeader(header, size);
  const length = header.readUInt32LE(12);
  if (
    !length ||
    length % 4 ||
    length + 20 > size ||
    header.readUInt32LE(16) !== 0x4e4f534a
  )
    throw new ContentError('角色檔案格式錯誤');
  if (length > MAX_VRM_JSON_BYTES)
    throw new ContentError('VRM 的模型描述超過 8 MiB 上限', 413);
  const json = Buffer.alloc(length);
  const { bytesRead } = await handle.read(json, 0, length, 20);
  let model;
  try {
    model = JSON.parse(json.toString('utf8', 0, bytesRead));
  } catch {
    throw new ContentError('角色檔案格式錯誤');
  }
  if (!model?.extensions?.VRMC_vrm && !model?.extensions?.VRM)
    throw new ContentError('請選擇 VRM 0.x 或 1.0 角色檔案');
  for (const resources of [model.buffers, model.images]) {
    if (resources === undefined) continue;
    if (!Array.isArray(resources)) throw new ContentError('角色檔案格式錯誤');
    if (
      resources.some(
        (resource) =>
          resource?.uri !== undefined &&
          (typeof resource.uri !== 'string' ||
            !resource.uri.startsWith('data:'))
      )
    )
      throw new ContentError('VRM 的貼圖與資源必須內嵌在檔案中');
  }
}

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
  // Call went quiet (COMP36). The thread hides this turn the same way.
  quiet: '（通話中對方一陣子沒說話。你先開口說一句）',
});

/** How a companion looks and sounds; the app draws and voices it. */
export const DEFAULT_LOOK = {
  hair: 'long',
  hairColor: '#4a3a6e',
  eyeColor: '#5b4a8a',
  skin: '#ffe9de',
  renderer: 'svg',
  outfit: 'vneck',
  outfitColor: '#8f7fe0',
  accessory: 'heart',
};
const LOOK_CHOICES = /** @type {Record<string, string[]>} */ ({
  renderer: ['svg', '3d', 'vrm'],
  outfit: ['vneck', 'hoodie', 'sailor'],
  hair: ['long', 'bob', 'twintails', 'ponytail', 'short'],
  accessory: ['heart', 'ribbon', 'glasses', 'flower', 'none'],
});
export const DEFAULT_VOICE = { pitch: 1.2, rate: 1.05 };
/** Quiet-time talk on a call (COMP36). Off until the editor turns it on. */
export const DEFAULT_IDLE = { idleTalk: false, idleDelay: 20, idleLimit: 2 };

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
  '<memory> 裡是你記得的事；<about_user> 是使用者自己寫的介紹；<summary> 是離開最近對話的摘要。自然地用，不要逐條複述。',
  `聊到你們一起在某個地方或時刻時，可以在回覆最後加上 [場景：名稱]，名稱只能是：${SCENES.join('、')}。`,
].join('\n');

/** Call-only gestures, separate from the face. */
export const ACTIONS = {
  點頭: 'nod',
  歪頭: 'tilt',
  揮手: 'wave',
};

// The same companion, told how you are talking right now.
const MODES = {
  text: '現在是傳訊息：回得簡短，像通訊軟體聊天，可以用表情符號，不要描寫動作。',
  call: '現在是通話，你的話會被念出來：口語、自然，不要用表情符號、符號或條列。可以在回覆最後加上 [動作：名稱]，名稱只能是：點頭、歪頭、揮手。',
};

const MEMORY_LINES = 60;
const ABOUT_ME_LIMIT = 2000;
const SUMMARY_LIMIT = 4000;
const HISTORY = 20;
const DAY_FILE = /^\d{4}-\d{2}-\d{2}\.mdx$/;
const ID = /^[a-z0-9-]{1,40}$/;

/** Local guess when the model omitted or mistyped the face tag (COMP37). */
const GUESSES = /** @type {[string, RegExp][]} */ ([
  ['shy', /害羞|不好意思|臉紅|好羞/],
  ['angry', /生氣|討厭|好煩|氣死/],
  ['sad', /難過|傷心|可惜|抱歉|對不起|想哭/],
  ['surprised', /嚇到|竟然|真的假的|哇[！!]/],
  ['thinking', /讓我想想|我想想|或許|也許/],
  ['happy', /太好了|好開心|哈哈|嘿嘿|好耶|真棒|喜歡/],
]);

/** @param {string} text */
function guessEmotion(text) {
  for (const [emotion, pattern] of GUESSES) {
    const finder = new RegExp(pattern.source, `${pattern.flags}g`);
    for (const match of text.matchAll(finder)) {
      const before = match.index > 0 ? text[match.index - 1] : '';
      // 「不喜歡」「別難過」 are not the face those words name.
      if (before === '不' || before === '沒' || before === '別') continue;
      return emotion;
    }
  }
  return 'neutral';
}

/** How strong the face is. Neutral stays 0; a plain line is milder than a shout.
 * @param {string} text
 * @param {string} emotion
 */
function guessIntensity(text, emotion) {
  if (emotion === 'neutral') return 0;
  if (/[！!]|太|超|非常|真的|好開心|氣死|想哭|好羞/.test(text)) return 1;
  return 0.7;
}

/**
 * Splits the model's reply into what is said, the face to show and what to
 * remember. A known tag wins; a missing or unknown tag is guessed from the
 * words, or stays neutral. Tags never reach the speech.
 * @param {string} raw
 */
export function parseReply(raw) {
  let text = raw.trim();
  let emotion = '';
  /** @type {string | undefined} */
  let scene;
  /** @type {string | undefined} */
  let action;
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
    .replace(/\[(?:動作|动作)[：:]\s*([^\]]+)\]/g, (_, name) => {
      const picked = String(name).trim();
      action =
        ACTIONS[/** @type {keyof typeof ACTIONS} */ (picked)] ??
        (picked === 'nod' || picked === 'tilt' || picked === 'wave'
          ? picked
          : undefined);
      return '';
    })
    // Stray emotion tags later in the text are not spoken.
    .replace(new RegExp(`\\[(${EMOTIONS.join('|')})\\]`, 'gi'), '')
    .trim();
  if (!emotion) emotion = guessEmotion(text);
  return {
    text,
    emotion,
    intensity: guessIntensity(text, emotion),
    remember,
    ...(scene ? { scene } : {}),
    ...(action ? { action } : {}),
  };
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

/** @param {Record<string, unknown>} data */
function cleanIdle(data) {
  const delay = Number(data.idleDelay);
  const limit = Number(data.idleLimit);
  return {
    idleTalk: data.idleTalk === true,
    idleDelay: Number.isFinite(delay)
      ? Math.min(120, Math.max(1, Math.round(delay)))
      : DEFAULT_IDLE.idleDelay,
    idleLimit: Number.isFinite(limit)
      ? Math.min(5, Math.max(1, Math.round(limit)))
      : DEFAULT_IDLE.idleLimit,
  };
}

/**
 * 陪伴: characters to talk to. Each lives in `workspace/companion/<id>/`:
 * `profile.md` (name, look, voice and model in frontmatter; the persona as
 * the body), `memory.md` (one remembered fact per line), `summary.md` (talk
 * that left the recent window) and one `YYYY-MM-DD.mdx` per day of
 * conversation, like the diary. Backed up with the workspace, never
 * published. Only the private model answers.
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
      ...cleanIdle(data),
      persona: content.trim(),
    };
  }
  /** @typedef {Awaited<ReturnType<typeof profile>>} Companion */
  /** @param {Companion} companion */
  const writeProfile = async (companion) => {
    const file = path.join(folder(companion.id), 'profile.md');
    // Preserve hand-edited fields while allowing the model and voice to reset.
    const { data } = matter(await readOr(file, ''));
    const {
      model: _model,
      voice,
      look,
      idleTalk: _idleTalk,
      idleDelay: _idleDelay,
      idleLimit: _idleLimit,
      ...extra
    } = data;
    const { name: _name, ...voiceExtra } = voice ?? {};
    await writeAtomic(
      file,
      stringifyNote(`\n${companion.persona.trim()}\n`, {
        ...extra,
        name: companion.name,
        ...(companion.model ? { model: companion.model } : {}),
        look: { ...look, ...companion.look },
        voice: { ...voiceExtra, ...companion.voice },
        idleTalk: companion.idleTalk,
        idleDelay: companion.idleDelay,
        idleLimit: companion.idleLimit,
      })
    );
  };

  /** @param {string} id */
  async function avatarPath(id) {
    const dir = folder(id);
    const expected = path.join(
      await realpath(path.dirname(root)),
      path.basename(root),
      id
    );
    if ((await realpath(dir).catch(() => '')) !== expected)
      throw new ContentError('找不到這位伴侶', 404);
    return path.join(expected, 'avatar.vrm');
  }

  /** @param {string} file */
  async function avatarExists(file) {
    const info = await lstat(file).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
    if (info && !info.isFile())
      throw new ContentError('角色檔案不是一般檔案', 404);
    return Boolean(info);
  }

  /** Only the companion's own regular model. @param {string} id */
  async function avatar(id) {
    const file = await avatarPath(id);
    if (!(await avatarExists(file)))
      throw new ContentError('找不到角色檔案', 404);
    const handle = await open(
      file,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const info = await handle.stat();
      if (!info.isFile() || info.size > MAX_AVATAR_BYTES)
        throw new ContentError('角色檔案必須是 64 MiB 以內的 VRM');
      const header = Buffer.alloc(12);
      await handle.read(header, 0, 12, 0);
      validateAvatarHeader(header, info.size);
      return { handle, size: info.size };
    } catch (error) {
      await handle.close();
      throw error;
    }
  }

  /** @param {string} id */
  async function avatarStatus(id) {
    return { present: await avatarExists(await avatarPath(id)) };
  }

  /** @param {string} file @param {string} id */
  async function avatarTrash(file, id) {
    const trash = path.join(path.dirname(path.dirname(file)), '.trash');
    await mkdir(trash, { recursive: true });
    if (!(await lstat(trash)).isDirectory())
      throw new ContentError('無法開啟陪伴的垃圾桶');
    return path.join(trash, `${id}-${randomUUID()}.vrm`);
  }

  /** @param {string} id @param {AsyncIterable<Buffer>} body */
  function saveAvatar(id, body) {
    return serial(id, async () => {
      const file = await avatarPath(id);
      await profile(id);
      const replacing = await avatarExists(file);
      const temp = `${file}.${randomUUID()}.tmp`;
      const handle = await open(temp, 'wx+');
      let size = 0;
      try {
        try {
          await handle.writeFile(
            (async function* () {
              for await (const chunk of body) {
                size += chunk.length;
                if (size > MAX_AVATAR_BYTES)
                  throw new ContentError('角色檔案超過 64 MiB 上限', 413);
                yield chunk;
              }
            })()
          );
          await validateVrm(handle, size);
        } finally {
          await handle.close();
        }
        if (replacing) await link(file, await avatarTrash(file, id));
        await rename(temp, file);
        return { present: true };
      } finally {
        await rm(temp, { force: true });
      }
    });
  }

  /** @param {string} id */
  function removeAvatar(id) {
    return serial(id, async () => {
      const file = await avatarPath(id);
      if (await avatarExists(file))
        await rename(file, await avatarTrash(file, id));
      return { present: false };
    });
  }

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
      ...DEFAULT_IDLE,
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
      ...cleanIdle(payload),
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
    const summary = await readSummary(companion.id);
    return {
      instruction: `${companion.persona}\n\n${RULES}\n${call ? MODES.call : MODES.text}\n關係（聊過 ${bond.days} 天，${bond.name}）：${bond.tone}`,
      context: `${me ? `<about_user>\n${me}\n</about_user>\n` : ''}${diaryDays ? `<user_diary>\n他同意讓你看的日記整理（只在自然的時候提起，不要逐條念出來）：\n${diaryDays}\n</user_diary>\n` : ''}${summary ? `<summary>\n${summary}\n</summary>\n` : ''}<memory>\n${facts.slice(-MEMORY_LINES).join('\n') || '（還沒有）'}\n</memory>\n現在時間：${at}`,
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
    let intensity = 0;
    /** @type {string | undefined} */
    let scene;
    /** @type {string | undefined} */
    let action;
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
      intensity = reply.intensity;
      scene = reply.scene;
      action = reply.action;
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
    // Summary failure must not hide the reply that was already saved.
    await foldSummary(companion).catch(() => {});
    return {
      chat,
      emotion,
      intensity,
      ...(scene ? { scene } : {}),
      ...(action ? { action } : {}),
      memories: await memory(companion.id),
    };
  }

  /** @param {string} id */
  async function readSummary(id) {
    return (await readOr(path.join(folder(id), 'summary.md'), '')).trim();
  }

  /**
   * Hand-edited summary. The fold cursor stays, so later talk is added to
   * this text instead of replacing it.
   * @param {string} id @param {unknown} text
   */
  async function setSummary(id, text) {
    await profile(id);
    const kept = String(text ?? '').trim();
    if (kept.length > SUMMARY_LIMIT)
      throw new ContentError(`摘要太長（最多 ${SUMMARY_LIMIT} 字）`);
    await serial(`${id}/summary`, () =>
      writeAtomic(path.join(folder(id), 'summary.md'), kept ? `${kept}\n` : '')
    );
    return kept;
  }

  /** @param {{ day: string, at: string, role: string }} item */
  const messageKey = (item) => `${item.day}\t${item.at}\t${item.role}`;

  /** Every saved turn, oldest first. @param {string} id */
  async function allTurns(id) {
    /** @type {{ day: string, at: string, role: string, content: string }[]} */
    const turns = [];
    for (const dayName of [...(await days(id))].reverse())
      for (const message of (await day(id, dayName)).messages)
        turns.push({
          day: dayName,
          at: message.at,
          role: message.role,
          content: message.content || message.error || '',
        });
    return turns;
  }

  /**
   * The same recent window `say` sends: today and the previous chat day,
   * paired, last HISTORY messages.
   * @param {string} id @param {string} today
   */
  async function liveTurns(id, today) {
    const [latest, previous] = (await days(id)).filter((item) => item <= today);
    /** @type {{ day: string, at: string, role: string, content: string }[]} */
    const recent = [];
    if (previous && latest === today)
      for (const message of (await day(id, previous)).messages)
        recent.push({
          day: previous,
          at: message.at,
          role: message.role,
          content: message.content,
        });
    if (latest)
      for (const message of (await day(id, latest)).messages)
        recent.push({
          day: latest,
          at: message.at,
          role: message.role,
          content: message.content,
        });
    /** @type {typeof recent} */
    const paired = [];
    for (let i = 0; i + 1 < recent.length; i += 1)
      if (
        recent[i].role === 'user' &&
        recent[i + 1].role === 'assistant' &&
        recent[i + 1].content
      )
        paired.push(recent[i], recent[i + 1]);
    return paired.slice(-HISTORY);
  }

  /**
   * Fold talk that left the recent window into summary.md. A failed model
   * call leaves the previous summary in place.
   * @param {{ id: string, model: string }} companion
   */
  async function foldSummary(companion) {
    const today = diaryToday(now());
    const live = await liveTurns(companion.id, today);
    const liveKeys = new Set(live.map(messageKey));
    const firstLive = live[0] ? messageKey(live[0]) : '';
    const through = (
      await readOr(path.join(folder(companion.id), 'summary-through.txt'), '')
    ).trim();
    /** @type {{ day: string, at: string, role: string, content: string }[]} */
    const pending = [];
    let started = !through;
    for (const turn of await allTurns(companion.id)) {
      const key = messageKey(turn);
      if (!started) {
        if (key === through) started = true;
        continue;
      }
      if (liveKeys.has(key) || (firstLive && key === firstLive)) break;
      pending.push(turn);
    }
    if (!pending.length) return;
    const current = await readSummary(companion.id);
    const { text } = await generate({
      use: 'finance',
      ...(companion.model ? { model: companion.model } : {}),
      instruction:
        '把離開最近對話的內容併進既有摘要。保留人名、約定和還沒結束的事。用繁體中文，只輸出摘要本文。這是對話摘要。',
      context: `既有摘要：\n${current || '無'}\n\n新離開的對話：\n${pending
        .map((turn) => `${turn.role === 'user' ? '他' : '她'}：${turn.content}`)
        .join('\n')}`,
    });
    const kept = String(text ?? '')
      .trim()
      .replace(/^（還沒有）\s*/, '')
      .replace(/^無$/, '')
      .slice(0, SUMMARY_LIMIT);
    if (!kept) return;
    await serial(`${companion.id}/summary`, async () => {
      await writeAtomic(
        path.join(folder(companion.id), 'summary.md'),
        `${kept}\n`
      );
      await writeAtomic(
        path.join(folder(companion.id), 'summary-through.txt'),
        `${messageKey(pending[pending.length - 1])}\n`
      );
    });
  }

  return {
    list,
    save,
    profile,
    avatar,
    avatarStatus,
    saveAvatar,
    removeAvatar,
    memory,
    setMemory,
    summary: readSummary,
    setSummary,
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
