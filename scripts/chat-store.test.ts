import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createChatStore, parseChat, serializeChat } from './chat-store.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(
    roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))
  );
});

test('chats are MDX files with one Message block per turn', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chats-'));
  roots.push(root);
  const store = createChatStore(root);
  const chat = await store.create();
  await store.update(chat.id, (current) => ({
    ...current,
    title: '牛肉湯',
    messages: [
      {
        role: 'user',
        at: '2026-11-06T10:00:00.000Z',
        content: '我的筆記有提到牛肉湯嗎？',
      },
      {
        role: 'assistant',
        at: '2026-11-06T10:00:05.000Z',
        content: '有，**台南**那篇。\n\n- 第一點\n- 第二點',
        sources: ['p1', 'p2'],
        proposals: [
          { id: 'x1', kind: 'create', title: 'T', markdown: '# T\n' },
        ],
      },
    ],
  }));
  const raw = await readFile(path.join(root, `${chat.id}.mdx`), 'utf8');
  expect(raw).toContain('title: 牛肉湯');
  expect(raw).toContain(
    '<Message role="user" at="2026-11-06T10:00:00.000Z">\n\n我的筆記有提到牛肉湯嗎？\n\n</Message>'
  );
  expect(raw).toContain('sources="p1 p2"');
  const read = await store.read(chat.id);
  expect(read.messages[1]).toMatchObject({
    role: 'assistant',
    content: '有，**台南**那篇。\n\n- 第一點\n- 第二點',
    sources: ['p1', 'p2'],
    proposals: [{ id: 'x1', kind: 'create', title: 'T', markdown: '# T\n' }],
  });
  expect((await store.list())[0]).toMatchObject({
    id: chat.id,
    title: '牛肉湯',
    messages: 2,
  });
});

test('text that is not valid MDX is kept readable and the file still parses', () => {
  const chat = {
    id: '00000000-0000-4000-8000-000000000000',
    title: 'x',
    createdAt: '2026-11-06T00:00:00.000Z',
    updatedAt: '2026-11-06T00:00:00.000Z',
    messages: [
      {
        role: 'assistant',
        at: 'a',
        content: 'Use {braces} and <div> and </Message> here',
      },
      { role: 'user', at: 'b', content: '' },
    ],
  };
  const parsed = parseChat(serializeChat(chat));
  expect(parsed.messages).toHaveLength(2);
  expect(parsed.messages[0].content).toBe(
    'Use \\{braces\\} and \\<div\\> and \\</Message\\> here'
  );
  expect(parsed.messages[1].content).toBe('');
});

test('rename, delete to a bin, and invalid ids', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chats-'));
  roots.push(root);
  const store = createChatStore(root);
  const chat = await store.create('First');
  await store.rename(chat.id, '  Renamed  ');
  expect((await store.read(chat.id)).title).toBe('Renamed');
  await store.remove(chat.id);
  expect(await store.list()).toEqual([]);
  expect(await readdir(path.join(root, '.deleted'))).toEqual([
    `${chat.id}.mdx`,
  ]);
  await expect(store.read('../etc')).rejects.toMatchObject({ status: 400 });
  await expect(store.read(chat.id)).rejects.toMatchObject({ status: 404 });
});
