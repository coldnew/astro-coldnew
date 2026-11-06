import { mkdir, mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function listen(server: ReturnType<typeof createServer>) {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      )
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return address.port;
}

/** A local Chat Completions stand-in that replays scripted replies. */
async function fakeModel(replies: object[]) {
  const bodies: { messages: { role: string; content: string }[] }[] = [];
  const port = await listen(
    createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        bodies.push(JSON.parse(body));
        const message = replies.shift() ?? { content: '完' };
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message }] }));
      });
    })
  );
  return { endpoint: `http://127.0.0.1:${port}/v1/chat/completions`, bodies };
}

async function setup(replies: object[]) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'chat-api-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  const port = await listen(
    createServer((req, res) => {
      void api.handle(req, res, () => {
        res.statusCode = 404;
        res.end();
      });
    })
  );
  const request = async (route: string, data?: unknown) => {
    const response = await fetch(
      `http://127.0.0.1:${port}/api/workspace/${route}`,
      data === undefined
        ? {}
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(data),
          }
    );
    return { status: response.status, data: await response.json() };
  };
  const model = await fakeModel(replies);
  const settings = (await request('settings')).data;
  await request('settings', {
    ...settings,
    enabled: true,
    endpoint: model.endpoint,
    model: 'fake',
  });
  return { root, request, model };
}

const call = (id: string, name: string, args: object) => ({
  content: '',
  tool_calls: [
    {
      id,
      type: 'function',
      function: { name, arguments: JSON.stringify(args) },
    },
  ],
});

test('a chat answers from notes and approved proposals become private MDX pages', async () => {
  const { root, request, model } = await setup([
    call('c1', 'search_notes', { query: '牛肉湯' }),
    { content: '找到 [牛肉湯](page:X)。' },
    call('c2', 'propose_new_page', { title: '湯單', markdown: '- 牛肉湯' }),
    { content: '已提出建議。' },
  ]);
  const note = await request('page', {
    frontmatter: { title: '牛肉湯', workspaceId: 'personal' },
    markdown: '阿村要排隊。\n',
  });
  expect(note.status).toBe(200);
  const created = await request('chats', {});
  expect(created.status).toBe(201);
  const id = created.data.chat.id;

  const first = await request('chat/send', { id, text: '牛肉湯？' });
  expect(first.status).toBe(200);
  expect(first.data.chat.title).toBe('牛肉湯？');
  expect(first.data.chat.messages[1].content).toBe('找到 [牛肉湯](page:X)。');
  expect(model.bodies[1].messages.at(-1)?.content).toContain(note.data.post.id);

  const second = await request('chat/send', { id, text: '幫我建一頁' });
  const proposal = second.data.chat.messages[3].proposals[0];
  expect(proposal).toMatchObject({ kind: 'create', status: 'pending' });
  expect((await request('pages')).data.posts).toHaveLength(1);

  const applied = await request('chat/apply', { id, proposalId: proposal.id });
  expect(applied.status).toBe(200);
  expect(applied.data.chat.messages[3].proposals[0]).toMatchObject({
    status: 'applied',
    pageId: applied.data.post.id,
  });
  const raw = await readFile(
    path.join(root, 'pages', applied.data.post.path),
    'utf8'
  );
  expect(raw).toContain('published: false');
  expect(raw).toContain('- 牛肉湯');
  expect(
    (await request('chat/apply', { id, proposalId: proposal.id })).status
  ).toBe(409);

  const file = await readFile(path.join(root, 'chats', `${id}.mdx`), 'utf8');
  expect(file).toContain('<Message role="user"');
  expect((await request('chats')).data.chats[0]).toMatchObject({
    id,
    messages: 4,
  });
});

test('append proposals keep the note and record a history checkpoint', async () => {
  const { root, request } = await setup([]);
  const note = await request('page', {
    frontmatter: { title: '清單', workspaceId: 'personal' },
    markdown: '第一行\n',
  });
  const { id } = (await request('chats', {})).data.chat;
  // Seed a pending append proposal directly through the agent's file format.
  const { createChatStore } = await import('./chat-store.mjs');
  await createChatStore(path.join(root, 'chats')).update(id, (chat) => ({
    ...chat,
    messages: [
      {
        role: 'assistant',
        at: 'a',
        content: '建議補充',
        proposals: [
          {
            id: 'p1',
            kind: 'append',
            pageId: note.data.post.id,
            title: '清單',
            markdown: '第二行',
            status: 'pending',
          },
          {
            id: 'p2',
            kind: 'create',
            title: '不要',
            markdown: 'x',
            status: 'pending',
          },
        ],
      },
    ],
  }));
  const applied = await request('chat/apply', { id, proposalId: 'p1' });
  expect(applied.status).toBe(200);
  expect(applied.data.post.markdown).toBe('第一行\n\n第二行\n');
  const dismissed = await request('chat/dismiss', { id, proposalId: 'p2' });
  expect(dismissed.data.chat.messages[0].proposals[1].status).toBe('dismissed');
  expect(await readdir(path.join(root, 'history'))).toHaveLength(1);

  expect(
    (await request('chat/rename', { id, title: '補充' })).data.chat.title
  ).toBe('補充');
  expect((await request('chat/delete', { id })).status).toBe(200);
  expect((await request('chats')).data.chats).toEqual([]);
  expect((await request(`chat?id=${id}`)).status).toBe(404);
  expect((await request('chat?id=../x')).status).toBe(400);
});
