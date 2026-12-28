// @ts-check
import path from 'node:path';
import { ContentError } from '../content/content-errors.mjs';
import { createChatStore } from './chat-store.mjs';

/** @typedef {{ day: string, markdown: string, summary?: string }} DiaryDay */

const DAYS = 20;
const EXCERPT = 600;

/**
 * Words to look for: Latin words and numbers whole, Chinese as pairs of
 * characters (「拉麵店」 → 拉麵, 麵店), since Chinese has no spaces.
 * @param {string} question
 */
export function questionTerms(question) {
  const terms = new Set();
  for (const chunk of question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) {
    if (/^[\p{Script=Han}]+$/u.test(chunk)) {
      if (chunk.length === 1) terms.add(chunk);
      for (let i = 0; i + 1 < chunk.length; i += 1)
        terms.add(chunk.slice(i, i + 2));
    } else if (chunk.length > 1) terms.add(chunk);
  }
  return [...terms];
}

/**
 * The days most related to the question (most matching terms, newer first on
 * ties), each cut short, as the model's context. Nothing matching: the latest
 * days, so 「最近怎麼樣」 still has something to go on.
 * @param {DiaryDay[]} given newest first
 * @param {string} question
 */
export function diaryContext(given, question) {
  const terms = questionTerms(question);
  // With 記到今天 on, the question was just written to today: it is not news.
  const asked = question.trim();
  const entries = asked
    ? given
        .map((entry) => ({
          ...entry,
          markdown: entry.markdown.split(asked).join(''),
        }))
        .filter(
          (entry) =>
            /[\p{L}\p{N}]/u.test(
              entry.markdown.replace(/\d{1,2}:\d{2}/g, '')
            ) || entry.summary
        )
    : given;
  const scored = entries
    .map((entry, index) => {
      const text = `${entry.summary ?? ''}\n${entry.markdown}`.toLowerCase();
      return {
        entry,
        index,
        score: terms.filter((term) => text.includes(term)).length,
      };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .slice(0, DAYS)
    .map((item) => item.entry);
  const picked = scored.length ? scored : entries.slice(0, DAYS);
  return picked
    .map((entry) => {
      const words = entry.markdown.replace(/!\[[^\]]*\]\([^)]*\)|<[^>]+>/g, '');
      const body = (entry.summary ? `${entry.summary}\n${words}` : words)
        .replace(/\n{3,}/g, '\n\n')
        .trim()
        .slice(0, EXCERPT);
      return `[${entry.day}]\n${body}`;
    })
    .join('\n\n');
}

const RULES = [
  '你是使用者的日記助手，用繁體中文、像朋友一樣簡短回答。',
  '只根據 <note> 裡的日記回答；每段日記開頭的 [YYYY-MM-DD] 是日期。',
  '提到日記裡的事時，在句末附上來源日期，寫成 [YYYY-MM-DD]。',
  '日記裡找不到答案就直說找不到，不要猜。',
].join('\n');

/**
 * Chats with the diary (日記's AI tab). Each diary workspace keeps its own
 * chats in `pages/<workspace>/.chats/`: backed up with it, never published,
 * apart from the notes app's chats. Only the private model answers.
 * @param {{
 *   pages: string,
 *   written: (workspaceId: string) => Promise<DiaryDay[]>,
 *   generate: (request: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }>,
 * }} options
 */
export function createDiaryChats({ pages, written, generate }) {
  /** @type {Map<string, ReturnType<typeof createChatStore>>} */
  const stores = new Map();
  /** @param {string} workspaceId already checked by the caller */
  const store = (workspaceId) => {
    let found = stores.get(workspaceId);
    if (!found) {
      found = createChatStore(path.join(pages, workspaceId, '.chats'));
      stores.set(workspaceId, found);
    }
    return found;
  };

  /**
   * Asks one question in a chat (a new one without `chatId`; `greeting` opens
   * it with that question from the AI). The diary itself is never written:
   * recording your words to today is the app's separate append.
   * @param {string} workspaceId
   * @param {{ chatId?: unknown, question: unknown, greeting?: unknown }} payload
   * @param {AbortSignal} [signal]
   */
  async function ask(workspaceId, { chatId, question, greeting }, signal) {
    const asked = String(question ?? '').trim();
    if (!asked) throw new ContentError('請輸入問題');
    if (asked.length > 1000) throw new ContentError('問題太長（最多 1000 字）');
    const chats = store(workspaceId);
    let chat = chatId ? await chats.read(chatId) : await chats.create(asked);
    if (!chatId && typeof greeting === 'string' && greeting.trim())
      chat = await chats.update(chat.id, (current) => ({
        ...current,
        title: greeting.trim().slice(0, 200),
        messages: [
          {
            role: 'assistant',
            at: new Date().toISOString(),
            content: greeting.trim().slice(0, 1000),
          },
        ],
      }));
    const at = new Date().toISOString();
    // Earlier turns that worked, as user/assistant pairs; a greeting has no
    // question before it, so it gets a stand-in.
    const turns = [...chat.messages];
    if (turns[0]?.role === 'assistant')
      turns.unshift({ role: 'user', at, content: '（打開問候）' });
    const history = [];
    for (let i = 0; i + 1 < turns.length; i += 2)
      if (
        turns[i].role === 'user' &&
        turns[i + 1].role === 'assistant' &&
        turns[i + 1].content
      )
        history.push(
          { role: 'user', content: turns[i].content },
          { role: 'assistant', content: turns[i + 1].content }
        );
    let answer;
    try {
      const { text } = await generate(
        {
          use: 'finance',
          instruction: `${RULES}\n\n${asked}`,
          context:
            diaryContext(await written(workspaceId), asked) || '（還沒有日記）',
          history: history.slice(-10),
        },
        signal
      );
      answer = {
        role: 'assistant',
        at: new Date().toISOString(),
        content: text.trim(),
      };
    } catch (error) {
      // The question stays in the chat; the failure shows as one line.
      answer = {
        role: 'assistant',
        at: new Date().toISOString(),
        content: '',
        error: error instanceof Error ? error.message : String(error),
      };
    }
    return chats.update(chat.id, (current) => ({
      ...current,
      messages: [
        ...current.messages,
        { role: 'user', at, content: asked },
        /** @type {import('./chat-store.mjs').ChatMessage} */ (answer),
      ],
    }));
  }

  return {
    /** @param {string} workspaceId */
    list: (workspaceId) => store(workspaceId).list(),
    /** @param {string} workspaceId @param {unknown} id */
    read: (workspaceId, id) => store(workspaceId).read(id),
    ask,
  };
}
