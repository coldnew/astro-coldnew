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
import { parseKnowledge } from '../src/lib/knowledge-syntax.ts';
import { ContentError } from './content-errors.mjs';
import { stringifyNote } from './note-paths.mjs';

const ID = /^[a-f0-9-]{36}$/;
const quote = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/\n/g, '&#10;');

/** Text that would not survive as a <Message> child is kept readable but inert. */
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
      message.error ? `error="${quote(message.error)}"` : '',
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

export function parseChat(raw) {
  const parsed = matter(raw);
  const tree = parseKnowledge(parsed.content, 'mdx');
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
            first.position.start.offset,
            last.position.end.offset
          )
        : '';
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
    messages.push({
      role: props.role === 'assistant' ? 'assistant' : 'user',
      at: props.at ?? '',
      content,
      ...(props.sources
        ? { sources: props.sources.split(/\s+/).filter(Boolean) }
        : {}),
      ...(proposals.length ? { proposals } : {}),
      ...(changes.length ? { changes } : {}),
      ...(props.error ? { error: props.error } : {}),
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

export function createChatStore(
  root,
  { now = () => new Date(), withSource = (operation) => operation() } = {}
) {
  let queue = Promise.resolve();
  const serial = (fn) => {
    const result = queue.then(() => withSource(fn));
    queue = result.catch(() => {});
    return result;
  };
  const file = (id) => {
    if (!ID.test(String(id))) throw new ContentError('Invalid chat', 400);
    return path.join(root, `${id}.mdx`);
  };
  async function write(chat) {
    await mkdir(root, { recursive: true });
    const target = file(chat.id);
    const temp = `${target}.${randomUUID()}.tmp`;
    await writeFile(temp, serializeChat(chat), { flag: 'wx' });
    await rename(temp, target);
    return chat;
  }
  async function read(id) {
    try {
      return parseChat(await readFile(file(id), 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT')
        throw new ContentError('Chat not found', 404);
      throw error;
    }
  }
  async function list() {
    let names = [];
    try {
      names = (await readdir(root)).filter((name) =>
        /^[a-f0-9-]{36}\.mdx$/.test(name)
      );
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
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
  const update = (id, change) =>
    serial(async () => {
      const chat = await read(id);
      const next = await change(chat);
      next.updatedAt = now().toISOString();
      return write(next);
    });
  const rename_ = (id, title) =>
    update(id, (chat) => ({
      ...chat,
      title: String(title).trim().slice(0, 200),
    }));
  /** Deleted chats move aside instead of disappearing. */
  const remove = (id) =>
    serial(async () => {
      const source = file(id);
      const bin = path.join(root, '.deleted');
      await mkdir(bin, { recursive: true });
      try {
        await rename(source, path.join(bin, `${id}.mdx`));
      } catch (error) {
        if (error.code === 'ENOENT')
          throw new ContentError('Chat not found', 404);
        throw error;
      }
    });
  const purge = (id) => serial(() => rm(file(id), { force: true }));
  return { list, read, create, update, rename: rename_, remove, purge };
}
