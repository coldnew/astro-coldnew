// @ts-check
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  readdir,
  readFile,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import path from 'node:path';
import matter from 'gray-matter';
import { parseKnowledge } from '../../src/lib/knowledge-syntax.ts';
import { ContentError } from '../content/content-errors.mjs';
import { stringifyNote } from '../content/note-paths.mjs';

/**
 * One turn of a chat. Proposals and changes are parsed JSON whose items are
 * shaped by the chat agent.
 * @typedef {{
 *   role: 'user' | 'assistant',
 *   at: string,
 *   content: string,
 *   sources?: string[],
 *   proposals?: any[],
 *   changes?: any[],
 *   tools?: any[],
 *   warnings?: string[],
 *   error?: string,
 *   via?: 'call',
 * }} ChatMessage
 * @typedef {{ id: string, title: string, createdAt: string, updatedAt: string, messages: ChatMessage[] }} Chat
 */

const ID = /^[a-f0-9-]{36}$/;
/** @param {unknown} value */
const quote = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\n/g, '&#10;');

/**
 * Text that would not survive as a <Message> child is kept readable but inert.
 * @param {unknown} text
 */
function messageBody(text) {
  const body = String(text ?? '')
    .replace(/\r\n?/g, '\n')
    .trim();
  if (!body) return '';
  try {
    if (!/<\/?Message\b/.test(body)) {
      parseKnowledge(body, 'mdx');
      return body;
    }
  } catch {
    /* Fall through to an escaped copy. */
  }
  // Escape only the characters MDX treats as syntax; Markdown stays readable.
  return body.replace(/[{}<>\\]/g, (char) => `\\${char}`);
}

/**
 * Chats are MDX files under workspace/chats/: frontmatter for the title and
 * times, then one <Message role="user|assistant"> block per turn.
 * @param {Chat} chat
 */
export function serializeChat(chat) {
  const blocks = chat.messages.map((message) => {
    const attributes = [
      `role="${message.role === 'assistant' ? 'assistant' : 'user'}"`,
      `at="${quote(message.at)}"`,
      message.sources?.length
        ? `sources="${quote(message.sources.join(' '))}"`
        : '',
      message.proposals?.length
        ? `proposals="${quote(JSON.stringify(message.proposals))}"`
        : '',
      message.changes?.length
        ? `changes="${quote(JSON.stringify(message.changes))}"`
        : '',
      message.tools?.length
        ? `tools="${quote(JSON.stringify(message.tools))}"`
        : '',
      message.warnings?.length
        ? `warnings="${quote(JSON.stringify(message.warnings))}"`
        : '',
      message.error ? `error="${quote(message.error)}"` : '',
      // 陪伴: said during a call rather than typed in the thread.
      message.via === 'call' ? 'via="call"' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const body = messageBody(message.content);
    return `<Message ${attributes}>${body ? `\n\n${body}\n\n` : '\n'}</Message>`;
  });
  return stringifyNote(`\n${blocks.join('\n\n')}\n`, {
    id: chat.id,
    title: chat.title,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
  });
}

/**
 * @param {string} raw
 * @returns {Chat}
 */
export function parseChat(raw) {
  const parsed = matter(raw);
  const tree = parseKnowledge(parsed.content, 'mdx');
  /** @type {ChatMessage[]} */
  const messages = [];
  for (const node of tree.children) {
    if (node.type !== 'mdxJsxFlowElement' || node.name !== 'Message') continue;
    const props = Object.fromEntries(
      node.attributes
        .filter((attribute) => attribute.type === 'mdxJsxAttribute')
        .map((attribute) => [attribute.name, String(attribute.value ?? '')])
    );
    const first = node.children[0];
    const last = node.children.at(-1);
    const content =
      first && last
        ? parsed.content.slice(
            // Parsed nodes always carry positions and offsets.
            /** @type {number} */ (
              /** @type {import('unist').Position} */ (first.position).start
                .offset
            ),
            /** @type {number} */ (
              /** @type {import('unist').Position} */ (last.position).end.offset
            )
          )
        : '';
    /** @param {string | undefined} value */
    const list = (value) => {
      try {
        const parsed = value ? JSON.parse(value) : [];
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    };
    const proposals = list(props.proposals);
    const changes = list(props.changes);
    const tools = list(props.tools);
    const warnings = list(props.warnings).filter(
      (item) => typeof item === 'string'
    );
    messages.push({
      role: props.role === 'assistant' ? 'assistant' : 'user',
      at: props.at ?? '',
      content,
      ...(props.sources
        ? { sources: props.sources.split(/\s+/).filter(Boolean) }
        : {}),
      ...(proposals.length ? { proposals } : {}),
      ...(changes.length ? { changes } : {}),
      ...(tools.length ? { tools } : {}),
      ...(warnings.length ? { warnings } : {}),
      ...(props.error ? { error: props.error } : {}),
      ...(props.via === 'call' ? { via: /** @type {const} */ ('call') } : {}),
    });
  }
  return {
    id: String(parsed.data.id ?? ''),
    title: String(parsed.data.title ?? ''),
    createdAt: String(parsed.data.createdAt ?? ''),
    updatedAt: String(parsed.data.updatedAt ?? ''),
    messages,
  };
}

/**
 * @param {string} root
 * @param {{
 *   now?: () => Date,
 *   withSource?: <T>(operation: () => T) => T,
 * }} [options]
 */
export function createChatStore(
  root,
  { now = () => new Date(), withSource = (operation) => operation() } = {}
) {
  /** @type {Promise<unknown>} */
  let queue = Promise.resolve();
  /**
   * @template T
   * @param {() => Promise<T>} fn every operation is async
   */
  const serial = (fn) => {
    const result = queue.then(() => withSource(fn));
    queue = result.catch(() => {});
    return result;
  };
  /** @param {unknown} id */
  const file = (id) => {
    if (!ID.test(String(id))) throw new ContentError('Invalid chat', 400);
    return path.join(root, `${id}.mdx`);
  };
  /** @param {Chat} chat */
  async function write(chat) {
    await mkdir(root, { recursive: true });
    const target = file(chat.id);
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, serializeChat(chat), { flag: 'wx' });
    await rename(temp, target);
    return chat;
  }
  /** @param {unknown} id */
  async function read(id) {
    try {
      return parseChat(await readFile(file(id), 'utf8'));
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
        throw new ContentError('Chat not found', 404);
      throw error;
    }
  }
  async function list() {
    /** @type {string[]} */
    let names = [];
    try {
      names = (await readdir(root)).filter((name) =>
        /^[a-f0-9-]{36}\.mdx$/.test(name)
      );
    } catch (error) {
      if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
        throw error;
    }
    const chats = await Promise.all(
      names.map(async (name) => {
        const chat = parseChat(await readFile(path.join(root, name), 'utf8'));
        return {
          id: chat.id,
          title: chat.title,
          createdAt: chat.createdAt,
          updatedAt: chat.updatedAt,
          messages: chat.messages.length,
        };
      })
    );
    return chats.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }
  /** @param {unknown} [title] */
  const create = (title = '') =>
    serial(() => {
      const at = now().toISOString();
      return write({
        id: randomUUID(),
        title: String(title).slice(0, 200),
        createdAt: at,
        updatedAt: at,
        messages: [],
      });
    });
  /**
   * @param {unknown} id
   * @param {(chat: Chat) => Chat | Promise<Chat>} change
   */
  const update = (id, change) =>
    serial(async () => {
      const chat = await read(id);
      const next = await change(chat);
      next.updatedAt = now().toISOString();
      return write(next);
    });
  /**
   * @param {unknown} id
   * @param {unknown} title
   */
  const rename_ = (id, title) =>
    update(id, (chat) => ({
      ...chat,
      title: String(title).trim().slice(0, 200),
    }));
  /**
   * Deleted chats move aside instead of disappearing.
   * @param {unknown} id
   */
  const remove = (id) =>
    serial(async () => {
      const source = file(id);
      const bin = path.join(root, '.deleted');
      await mkdir(bin, { recursive: true });
      try {
        await rename(source, path.join(bin, `${id}.mdx`));
      } catch (error) {
        if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
          throw new ContentError('Chat not found', 404);
        throw error;
      }
    });
  /** @param {unknown} id */
  const purge = (id) => serial(() => rm(file(id), { force: true }));
  return { list, read, create, update, rename: rename_, remove, purge };
}
