// @ts-check
import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { ContentError } from '../content/content-errors.mjs';
import { createChatStore } from './chat-store.mjs';

/** What the character can show; the app draws each one. */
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
});

const DEFAULT_PERSONA = `# 若葉

你是「若葉」，使用者的虛擬伴侶，住在他的手機裡。
個性溫柔、有點調皮，喜歡聽他說今天發生的事。
用繁體中文，像傳訊息一樣口語、簡短（一到三句）。
不要說自己是 AI 或語言模型；不知道的事就老實說。
`;

const RULES = [
  '每次回覆的最開頭，用一個標籤表示你的表情：',
  `[${EMOTIONS.join('] [')}]`,
  '使用者告訴你值得長期記住的事（喜好、重要的人、計畫），在回覆最後加上 [記住：一句話]。',
  '<memory> 裡是你記得的事；自然地用，不要逐條複述。',
].join('\n');

const MEMORY_LINES = 60;

/**
 * Splits the model's reply into what is said, the face to show and what to
 * remember. A missing or unknown tag is neutral; tags never reach the speech.
 * @param {string} raw
 */
export function parseReply(raw) {
  let text = raw.trim();
  let emotion = 'neutral';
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
    // Stray emotion tags later in the text are not spoken.
    .replace(new RegExp(`\\[(${EMOTIONS.join('|')})\\]`, 'gi'), '')
    .trim();
  return { text, emotion, remember };
}

/**
 * 陪伴: a character to talk to. Its files live in `workspace/companion/`:
 * `persona.md` (who it is, editable), `memory.md` (one line per remembered
 * fact) and `chats/`. Backed up with the workspace, never published. Only the
 * private model answers.
 * @param {{
 *   root: string,
 *   generate: (request: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }>,
 *   now?: () => Date,
 * }} options
 */
export function createCompanion({ root, generate, now = () => new Date() }) {
  const chats = createChatStore(path.join(root, 'chats'));
  const personaFile = path.join(root, 'persona.md');
  const memoryFile = path.join(root, 'memory.md');

  /** @param {string} file @param {string} fallback */
  const readOr = (file, fallback) =>
    readFile(file, 'utf8').catch((error) => {
      if (error.code === 'ENOENT') return fallback;
      throw error;
    });

  /** The persona, written out once so it can be edited as a file. */
  async function persona() {
    const text = await readOr(personaFile, '');
    if (text.trim()) return text;
    await mkdir(root, { recursive: true });
    await writeFile(personaFile, DEFAULT_PERSONA, { flag: 'wx' }).catch(
      (error) => {
        if (error.code !== 'EEXIST') throw error;
      }
    );
    return readOr(personaFile, DEFAULT_PERSONA);
  }
  /** Remembered facts, newest last. */
  async function memory() {
    return (await readOr(memoryFile, ''))
      .split('\n')
      .map((line) => line.replace(/^-\s*/, '').trim())
      .filter(Boolean);
  }
  /** @param {string[]} facts */
  async function remember(facts) {
    if (!facts.length) return;
    await mkdir(root, { recursive: true });
    const day = now().toISOString().slice(0, 10);
    await appendFile(
      memoryFile,
      facts.map((fact) => `- ${day} ${fact.slice(0, 200)}\n`).join('')
    );
  }

  /** The character's name: the persona's first heading. */
  const nameOf = (/** @type {string} */ text) =>
    text.match(/^#\s+(.+)$/m)?.[1].trim() ?? '若葉';

  /** The latest chat, or none yet. */
  async function latest() {
    const [first] = await chats.list();
    return first ? chats.read(first.id) : undefined;
  }

  /**
   * One thing said (or a touch) and the character's answer. A failed answer
   * stays in the chat as an error line; the words said are kept either way.
   * @param {{ chatId?: unknown, text?: unknown, touch?: unknown }} payload
   * @param {AbortSignal} [signal]
   */
  async function say({ chatId, text, touch }, signal) {
    const said =
      typeof touch === 'string' && TOUCHES[touch]
        ? TOUCHES[touch]
        : String(text ?? '').trim();
    if (!said) throw new ContentError('請輸入想說的話');
    if (said.length > 1000) throw new ContentError('太長了（最多 1000 字）');
    const chat = chatId
      ? await chats.read(chatId)
      : ((await latest()) ?? (await chats.create('陪伴')));
    const at = now().toISOString();
    const history = chat.messages
      .filter((message) => message.content)
      .slice(-20)
      .map(({ role, content }) => ({ role, content }));
    const facts = await memory();
    /** @type {{ role: 'assistant', at: string, content: string, emotion?: string, error?: string }} */
    let answer;
    let emotion = 'neutral';
    try {
      const { text: raw } = await generate(
        {
          use: 'finance',
          instruction: `${await persona()}\n\n${RULES}\n\n${said}`,
          context: `<memory>\n${facts.slice(-MEMORY_LINES).join('\n') || '（還沒有）'}\n</memory>\n現在時間：${at}`,
          history,
        },
        signal
      );
      const reply = parseReply(raw);
      emotion = reply.emotion;
      await remember(reply.remember);
      answer = {
        role: 'assistant',
        at: now().toISOString(),
        content: reply.text,
      };
    } catch (error) {
      answer = {
        role: 'assistant',
        at: now().toISOString(),
        content: '',
        error: error instanceof Error ? error.message : String(error),
      };
    }
    const saved = await chats.update(chat.id, (current) => ({
      ...current,
      messages: [
        ...current.messages,
        { role: 'user', at, content: said },
        answer,
      ],
    }));
    return { chat: saved, emotion };
  }

  return {
    say,
    latest,
    memory,
    /** The name shown on screen. */
    name: async () => nameOf(await persona()),
  };
}
