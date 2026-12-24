import { execFileSync } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rm,
} from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from '../workspace/workspace-api.mjs';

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
type Body = {
  messages: { role: string; content: string }[];
  tools?: { function: { name: string } }[];
};
type Reply = object | ((body: Body) => object);
async function fakeModel(replies: Reply[]) {
  const bodies: Body[] = [];
  const port = await listen(
    createServer((req, res) => {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', () => {
        const parsed = JSON.parse(body);
        bodies.push(parsed);
        const next = replies.shift() ?? { content: '完' };
        const message = typeof next === 'function' ? next(parsed) : next;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ choices: [{ message }] }));
      });
    })
  );
  return { endpoint: `http://127.0.0.1:${port}/v1/chat/completions`, bodies };
}

async function setup(replies: Reply[], extra: object = {}) {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'chat-api-'))
  );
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
    // Chats answer only over SSE: 'send' reads the stream to its last event.
    if (route === 'send') {
      const events = await stream(port, 'chat/stream', data);
      const last = events.at(-1);
      return last?.type === 'done'
        ? { status: 200, data: { chat: last.chat } }
        : { status: 500, data: { error: last?.error } };
    }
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
    ...extra,
  });
  return { root, request, model, port };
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
    call('c2', 'create_note', { title: '湯單', markdown: '- 牛肉湯' }),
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

  const first = await request('send', { id, text: '牛肉湯？' });
  expect(first.status).toBe(200);
  expect(first.data.chat.title).toBe('牛肉湯？');
  expect(first.data.chat.messages[1].content).toBe('找到 [牛肉湯](page:X)。');
  expect(model.bodies[1].messages.at(-1)?.content).toContain(note.data.post.id);

  const second = await request('send', { id, text: '幫我建一頁' });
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

  // The non-streaming route had no caller and is gone.
  expect((await request('chat/send', { id, text: '還在嗎' })).status).toBe(404);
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

/** The JSON a tool returned to the model in its latest step. */
const lastTool = (body: Body) =>
  JSON.parse(
    body.messages.filter((m) => m.role === 'tool').at(-1)?.content ?? ''
  );

test('without permission edits become reviewed proposals: apply, then undo', async () => {
  let target = '';
  const { root, request, model } = await setup([
    () => call('c1', 'read_note', { id: target }),
    (body) =>
      call('c2', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        edits: [{ old_text: '第一句', new_text: '改過的第一句' }],
      }),
    (body) => {
      expect(lastTool(body)).toMatchObject({ proposed: true });
      // A second edit in the same answer builds on the first one; a single
      // change may come flat, as models that cannot nest arrays send it.
      return call('c3', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        old_text: '改過的第一句',
        new_text: '再改的第',
      });
    },
    (body) => {
      expect(lastTool(body)).toMatchObject({ proposed: true });
      // …or as the array written out as JSON text.
      return call('c3b', 'edit_note', {
        id: target,
        revision: lastTool(body).revision,
        edits: JSON.stringify([
          { old_text: '再改的第', new_text: '再改的第一句' },
        ]),
      });
    },
    (body) =>
      call('c4', 'update_properties', {
        id: target,
        revision: lastTool(body).revision,
        tags: ['審閱'],
      }),
    () => ({ content: '我提出了修改。' }),
  ]);
  const note = (
    await request('page', {
      frontmatter: { title: '審閱', workspaceId: 'personal' },
      markdown: '第一句。\n\n第二句。\n',
    })
  ).data.post;
  target = note.id;
  const file = path.join(root, 'pages', note.path);
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '改一下', pageIds: [] });
  expect(model.bodies[0].tools?.map((tool) => tool.function.name)).toEqual(
    expect.arrayContaining(['edit_note', 'create_note'])
  );
  // Nothing is written before the user applies.
  expect(await readFile(file, 'utf8')).toContain('第一句。');
  // Body and property changes to one note are one proposal.
  const proposals = sent.data.chat.messages[1].proposals;
  expect(proposals).toHaveLength(1);
  const [edit] = proposals;
  expect(edit).toMatchObject({
    kind: 'edit',
    pageId: note.id,
    status: 'pending',
    added: 1,
    removed: 1,
    fields: ['tags'],
  });
  expect(edit.diff).toContain('+ 再改的第一句。');

  const applied = await request('chat/apply', { id, proposalId: edit.id });
  expect(applied.status).toBe(200);
  expect(await readFile(file, 'utf8')).toContain('再改的第一句。');
  const record = applied.data.chat.messages[1].proposals[0];
  expect(record.status).toBe('applied');
  expect(record.before).toMatch(/\.mdx$/);
  expect(
    (await request(`page?id=${note.id}`)).data.post.frontmatter.tags
  ).toEqual(['審閱']);
  expect(
    (await request('chat/apply', { id, proposalId: edit.id })).status
  ).toBe(409);

  const undone = await request('chat/revert', { id, changeId: edit.id });
  expect(undone.status).toBe(200);
  expect(undone.data.chat.messages[1].proposals[0].status).toBe('reverted');
  expect(await readFile(file, 'utf8')).toContain('第一句。');
  expect(
    (await request(`page?id=${note.id}`)).data.post.frontmatter.tags
  ).toBeUndefined();
  expect((await request('chat/revert', { id, changeId: edit.id })).status).toBe(
    409
  );
});

test('a dismissed or locked proposal never writes', async () => {
  let target = '';
  const { root, request } = await setup([
    () => call('c1', 'read_note', { id: target }),
    (body) =>
      call('c2', 'write_note', {
        id: target,
        revision: lastTool(body).revision,
        markdown: '整篇換掉',
      }),
    () => ({ content: '好' }),
  ]);
  const note = (
    await request('page', {
      frontmatter: { title: '保留', workspaceId: 'personal' },
      markdown: '原文\n',
    })
  ).data.post;
  target = note.id;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '重寫' });
  const [proposal] = sent.data.chat.messages[1].proposals;
  expect(
    (await request('chat/dismiss', { id, proposalId: proposal.id })).data.chat
      .messages[1].proposals[0].status
  ).toBe('dismissed');
  expect(
    (await request('chat/apply', { id, proposalId: proposal.id })).status
  ).toBe(409);
  expect(await readFile(path.join(root, 'pages', note.path), 'utf8')).toContain(
    '原文'
  );
});

test('with permission the AI edits a note directly and the change can be undone', async () => {
  const { root, request, model } = await setup(
    [
      (body) =>
        call('c1', 'read_note', {
          id: (body.messages.at(-1)?.content ?? '').split(' ').at(-1),
        }),
      (body) => {
        const note = lastTool(body);
        return call('c2', 'edit_note', {
          id: note.id,
          revision: 'stale',
          edits: [{ old_text: '舊句子', new_text: '新句子' }],
        });
      },
      (body) => {
        const result = lastTool(body);
        expect(result.error).toBe('revision_mismatch');
        return call('c3', 'edit_note', {
          id: body.messages
            .filter((m) => m.role === 'tool')[0]
            .content.match(/"id":"([^"]+)"/)?.[1],
          revision: result.revision,
          edits: [{ old_text: '{x}', new_text: '{process.exit()}' }],
        });
      },
      (body) => {
        expect(lastTool(body).error).toMatch(/程式運算式/);
        const first = JSON.parse(
          body.messages.filter((m) => m.role === 'tool')[0].content
        );
        return call('c4', 'edit_note', {
          id: first.id,
          revision: first.revision,
          edits: [{ old_text: '舊句子', new_text: '新句子' }],
        });
      },
      { content: '已改好。' },
    ],
    { allowEdits: true }
  );
  const note = (
    await request('page', {
      frontmatter: { title: '文章', workspaceId: 'personal' },
      markdown: '第一段舊句子。\n\n變數 {x}\n',
    })
  ).data.post;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: `修改 ${note.id}` });
  expect(sent.status).toBe(200);
  expect(model.bodies[0].tools?.map((tool) => tool.function.name)).toEqual(
    expect.arrayContaining(['edit_note', 'write_note', 'create_note'])
  );
  const file = path.join(root, 'pages', note.path);
  expect(await readFile(file, 'utf8')).toContain('第一段新句子。');
  expect(await readFile(file, 'utf8')).toContain('{x}');
  const [change] = sent.data.chat.messages[1].changes;
  expect(change).toMatchObject({
    kind: 'edit',
    pageId: note.id,
    status: 'applied',
    added: 1,
    removed: 1,
  });
  expect(change.before).toMatch(/\.mdx$/);
  // The change list is kept in the chat file.
  expect(
    (await request(`chat?id=${id}`)).data.chat.messages[1].changes
  ).toEqual([change]);

  const reverted = await request('chat/revert', { id, changeId: change.id });
  expect(reverted.status).toBe(200);
  expect(reverted.data.chat.messages[1].changes[0].status).toBe('reverted');
  expect(await readFile(file, 'utf8')).toContain('第一段舊句子。');
  expect(
    (await request('chat/revert', { id, changeId: change.id })).status
  ).toBe(409);
});

test('one answer editing two notes: each result stands alone, a stale one writes nothing', async () => {
  const ids = { a: '', b: '', staleB: '' };
  const { root, request } = await setup(
    [
      () => call('c1', 'read_note', { id: ids.a }),
      (body) =>
        call('c2', 'edit_note', {
          id: ids.a,
          revision: lastTool(body).revision,
          edits: [{ old_text: '甲原文', new_text: '甲改寫' }],
        }),
      (body) => {
        expect(lastTool(body).ok).toBe(true);
        // A revision read before the user typed in note B.
        return call('c3', 'edit_note', {
          id: ids.b,
          revision: ids.staleB,
          edits: [{ old_text: '乙原文', new_text: '乙改寫' }],
        });
      },
      (body) => {
        expect(lastTool(body).error).toBe('revision_mismatch');
        return { content: '甲已改好；乙在讀取後有變更，沒有修改。' };
      },
    ],
    { allowEdits: true }
  );
  const create = async (title: string, markdown: string) =>
    (
      await request('page', {
        frontmatter: { title, workspaceId: 'personal' },
        markdown,
      })
    ).data.post;
  const a = await create('甲', '甲原文。\n');
  const b = await create('乙', '乙原文。\n');
  Object.assign(ids, { a: a.id, b: b.id, staleB: b.revision });
  const typed = await request('page', {
    path: b.path,
    revision: b.revision,
    frontmatter: b.frontmatter,
    markdown: '乙原文。\n\n使用者剛打的字。\n',
  });
  expect(typed.status).toBe(200);

  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '改甲和乙' });
  expect(sent.status).toBe(200);
  const fileOf = (post: { path: string }) =>
    readFile(path.join(root, 'pages', post.path), 'utf8');
  expect(await fileOf(a)).toContain('甲改寫。');
  // The stale edit wrote nothing and the user's words are intact.
  const bText = await fileOf(b);
  expect(bText).toContain('乙原文。');
  expect(bText).toContain('使用者剛打的字。');
  // Only the edit that happened is listed, so 復原 can only touch note A.
  const { changes } = sent.data.chat.messages[1];
  expect(changes).toHaveLength(1);
  expect(changes[0]).toMatchObject({ pageId: a.id, status: 'applied' });
});

test('after a direct edit or create, search and recent notes still answer', async () => {
  let target = '';
  const { request } = await setup(
    [
      () => call('c1', 'read_note', { id: target }),
      (body) =>
        call('c2', 'edit_note', {
          id: target,
          revision: lastTool(body).revision,
          edits: [{ old_text: '舊句子', new_text: '新句子' }],
        }),
      (body) => {
        expect(lastTool(body)).toMatchObject({ ok: true });
        return call('c3', 'search_notes', { query: '新句子' });
      },
      (body) => {
        expect(lastTool(body)).toEqual([
          expect.objectContaining({ id: target, title: '文章' }),
        ]);
        return call('c4', 'create_note', {
          title: 'AI 新頁',
          markdown: '新頁',
        });
      },
      () => call('c5', 'list_recent_notes', {}),
      (body) => {
        const recent = lastTool(body);
        expect(recent.map((note: { title: string }) => note.title)).toEqual(
          expect.arrayContaining(['文章', 'AI 新頁'])
        );
        for (const note of recent)
          expect(note.modifiedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        return call('c6', 'search_notes', { query: 'AI 新頁' });
      },
      (body) => {
        expect(lastTool(body)).toEqual([
          expect.objectContaining({ title: 'AI 新頁' }),
        ]);
        return { content: '完成' };
      },
    ],
    { allowEdits: true }
  );
  target = (
    await request('page', {
      frontmatter: { title: '文章', workspaceId: 'personal' },
      markdown: '舊句子。\n',
    })
  ).data.post.id;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '修改後再找' });
  expect(sent.status).toBe(200);
  expect(sent.data.chat.messages[1].error).toBeUndefined();
  expect(sent.data.chat.messages[1].content).toBe('完成');
  expect(sent.data.chat.messages[1].changes).toHaveLength(2);
});

test('created notes, properties, locks and later edits', async () => {
  let target = '';
  let locked = '';
  const { root, request } = await setup(
    [
      call('c1', 'create_note', { title: 'AI 新頁', markdown: '- 一\n- 二' }),
      () => call('c2', 'read_note', { id: target }),
      (body) =>
        call('c3', 'update_properties', {
          id: target,
          revision: lastTool(body).revision,
          published: true,
        }),
      (body) => {
        expect(lastTool(body).error).toMatch(/不能修改欄位 published/);
        return call('c4', 'read_note', { id: target });
      },
      (body) =>
        call('c5', 'update_properties', {
          id: target,
          revision: lastTool(body).revision,
          title: '新標題',
          tags: ['ai'],
        }),
      () => call('c6', 'read_note', { id: locked }),
      (body) =>
        call('c7', 'write_note', {
          id: locked,
          revision: lastTool(body).revision,
          markdown: '覆蓋',
        }),
      (body) => {
        expect(lastTool(body).error).toMatch(/已鎖定/);
        return { content: '完成' };
      },
    ],
    { allowEdits: true }
  );
  target = (
    await request('page', {
      frontmatter: { title: '舊標題', workspaceId: 'personal' },
      markdown: '內容\n',
    })
  ).data.post.id;
  const lockedNote = (
    await request('page', {
      frontmatter: { title: '鎖定', workspaceId: 'personal', locked: true },
      markdown: '不要動\n',
    })
  ).data.post;
  locked = lockedNote.id;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '整理' });
  expect(sent.status).toBe(200);
  const changes = sent.data.chat.messages[1].changes;
  expect(changes.map((item: { kind: string }) => item.kind)).toEqual([
    'create',
    'properties',
  ]);
  expect(changes[1].fields).toEqual(['title', 'tags']);
  const pages = (await request('pages')).data.posts;
  const created = pages.find(
    (page: { id: string }) => page.id === changes[0].pageId
  );
  expect(created.frontmatter.published).toBe(false);
  expect(
    await readFile(path.join(root, 'pages', lockedNote.path), 'utf8')
  ).toContain('不要動');

  // Undo the properties change: title and tags come back.
  expect(
    (await request('chat/revert', { id, changeId: changes[1].id })).status
  ).toBe(200);
  const restored = (await request(`page?id=${target}`)).data.post;
  expect(restored.frontmatter.title).toBe('舊標題');
  expect(restored.frontmatter.tags).toBeUndefined();

  // A page changed after the AI wrote it is not undone blindly.
  const page = (await request(`page?id=${changes[0].pageId}`)).data.post;
  await request('page', {
    path: page.path,
    revision: page.revision,
    frontmatter: {},
    markdown: '使用者改過\n',
  });
  expect(
    (await request('chat/revert', { id, changeId: changes[0].id })).status
  ).toBe(409);
});

test('undoing a created note moves it to the trash', async () => {
  const { request } = await setup(
    [
      call('c1', 'create_note', { title: '暫時', markdown: '草稿' }),
      { content: '好了' },
    ],
    { allowEdits: true }
  );
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '建立' });
  const [change] = sent.data.chat.messages[1].changes;
  expect(
    (await request('chat/revert', { id, changeId: change.id })).status
  ).toBe(200);
  const page = (await request('pages')).data.posts.find(
    (item: { id: string }) => item.id === change.pageId
  );
  expect(page?.deletedAt ?? page?.frontmatter?.deletedAt).toBeTruthy();
});

test('with auto-commit on, each answer commits the notes it changed as ai:', async () => {
  let target = '';
  const { root, request } = await setup(
    [
      () => call('c1', 'read_note', { id: target }),
      (body) =>
        call('c2', 'edit_note', {
          id: target,
          revision: lastTool(body).revision,
          edits: [{ old_text: '原本', new_text: '改過' }],
        }),
      { content: '好了' },
    ],
    { allowEdits: true, commitEdits: true }
  );
  const git = (...args: string[]) =>
    // Unquoted paths regardless of the machine's core.quotePath.
    execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
      cwd: root,
      encoding: 'utf8',
    });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'AI test');
  git('config', 'user.email', 'ai@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  const note = (
    await request('page', {
      frontmatter: { title: '提交測試', workspaceId: 'personal' },
      markdown: '原本的內容\n',
    })
  ).data.post;
  await request('page', {
    frontmatter: { title: '不相關', workspaceId: 'personal' },
    markdown: '別碰\n',
  });
  target = note.id;
  git('add', '-A', 'pages');
  git('commit', '-qm', 'Initial');
  // An unrelated local change must stay out of the AI's commit.
  const other = (await request('pages')).data.posts.find(
    (page: { title: string }) => page.title === '不相關'
  );
  await request('page', {
    path: other.path,
    revision: other.revision,
    frontmatter: {},
    markdown: '使用者自己的修改\n',
  });
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '改' });
  expect(sent.data.chat.messages[1].content).toBe('好了');
  expect(git('log', '-1', '--format=%s')).toBe('ai: 提交測試\n');
  expect(git('show', '--name-only', '--format=', 'HEAD').trim()).toBe(
    `pages/${note.path}`
  );
  expect(git('status', '--porcelain', '--', 'pages')).toContain(other.path);

  const [change] = sent.data.chat.messages[1].changes;
  await request('chat/revert', { id, changeId: change.id });
  expect(git('log', '-1', '--format=%s')).toBe('ai-revert: 提交測試\n');
});

/** Posts to an SSE route and returns every event it sent. */
async function stream(port: number, route: string, data: unknown) {
  const response = await fetch(
    `http://127.0.0.1:${port}/api/workspace/${route}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }
  );
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  return (await response.text())
    .split('\n')
    .filter((line) => line.startsWith('data:'))
    .map((line) => JSON.parse(line.slice(5)));
}

test('inline AI streams a read-only answer and never writes the note', async () => {
  let target = '';
  const { root, request, model, port } = await setup([
    () => call('c1', 'read_note', { id: target }),
    (body) => {
      expect(lastTool(body).markdown).toContain('原本的句子');
      return call('c2', 'write_note', {
        id: target,
        revision: lastTool(body).revision,
        markdown: '被覆蓋',
      });
    },
    (body) => {
      expect(lastTool(body).error).toMatch(/只能閱讀/);
      return { content: '更好的句子 {x}' };
    },
  ]);
  const note = (
    await request('page', {
      frontmatter: { title: '行內', workspaceId: 'personal' },
      markdown: '原本的句子\n',
    })
  ).data.post;
  target = note.id;
  const events = await stream(port, 'ai/inline', {
    instruction: '改善寫作',
    kind: 'block',
    target: '原本的句子',
    document: '原本的句子\n',
    pageId: note.id,
  });
  const done = events.find((event) => event.type === 'done');
  expect(done).toMatchObject({
    text: '更好的句子 {x}',
    mdx: '更好的句子 \\{x\\}',
  });
  expect(
    model.bodies[0].tools?.map((tool) => tool.function.name)
  ).not.toContain('write_note');
  expect(await readFile(path.join(root, 'pages', note.path), 'utf8')).toContain(
    '原本的句子'
  );
  const failed = await stream(port, 'ai/inline', { instruction: '' });
  expect(failed.at(-1)).toMatchObject({ type: 'error' });
});

test('inline AI reports the configuration error code when AI is off', async () => {
  const { request, port } = await setup([]);
  const settings = (await request('settings')).data;
  await request('settings', { ...settings, enabled: false });
  const events = await stream(port, 'ai/inline', { instruction: '摘要' });
  expect(events.at(-1)).toMatchObject({ type: 'error', code: 'disabled' });
});

test('editor drafts: proposals start from unsaved text and the editor applies them', async () => {
  let target = '';
  const { root, request, model } = await setup(
    [
      () => call('c1', 'read_note', { id: target }),
      (body) => {
        const read = lastTool(body);
        expect(read.markdown).toContain('尚未儲存的句子');
        expect(read.revision).toBe('r-editor');
        return call('c2', 'edit_note', {
          id: target,
          revision: read.revision,
          edits: [{ old_text: '尚未儲存的句子', new_text: 'AI 改寫的句子' }],
        });
      },
      (body) => {
        expect(lastTool(body)).toMatchObject({ proposed: true });
        return { content: '已提出建議。' };
      },
    ],
    // Even with direct edits allowed, the edited page only gets proposals.
    { allowEdits: true }
  );
  const note = (
    await request('page', {
      frontmatter: { title: '文章', workspaceId: 'personal' },
      markdown: '已儲存的句子。\n',
    })
  ).data.post;
  target = note.id;
  const file = path.join(root, 'pages', note.path);
  const markdown = '已儲存的句子。\n\n尚未儲存的句子。\n';
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', {
    id,
    text: '改寫選取處',
    activePageId: target,
    draft: {
      pageId: target,
      revision: 'r-editor',
      markdown,
      selection: { start: 9, end: 16 },
    },
  });
  expect(sent.status).toBe(200);
  expect(model.bodies[0].messages[0].content).toContain('尚未儲存的修改');
  expect(model.bodies[0].messages[0].content).toContain('第 9–16 字元');
  const [proposal] = sent.data.chat.messages[1].proposals;
  expect(proposal).toMatchObject({
    kind: 'edit',
    base: 'editor',
    revision: 'r-editor',
    status: 'pending',
  });
  expect(proposal.markdown).toBe('已儲存的句子。\n\nAI 改寫的句子。\n');
  expect(proposal.baseFingerprint).toEqual(expect.any(String));
  expect(sent.data.chat.messages[1].changes ?? []).toHaveLength(0);

  // The server never writes it; the editor applies, then marks it.
  expect(
    (await request('chat/apply', { id, proposalId: proposal.id })).status
  ).toBe(409);
  const applied = await request('chat/apply', {
    id,
    proposalId: proposal.id,
    editorApplied: true,
  });
  expect(applied.data.chat.messages[1].proposals[0].status).toBe('applied');
  expect(await readFile(file, 'utf8')).not.toContain('AI 改寫');
  expect(
    (await request('chat/revert', { id, changeId: proposal.id })).status
  ).toBe(409);
  const reverted = await request('chat/revert', {
    id,
    changeId: proposal.id,
    editorReverted: true,
  });
  expect(reverted.data.chat.messages[1].proposals[0].status).toBe('reverted');
  expect(await readFile(file, 'utf8')).toContain('已儲存的句子');
});

test('a draft for another page is ignored', async () => {
  let target = '';
  const { request } = await setup([
    () => call('c1', 'read_note', { id: target }),
    (body) => {
      expect(lastTool(body).markdown).toBe('檔案內容\n');
      return { content: '完' };
    },
  ]);
  target = (
    await request('page', {
      frontmatter: { title: '文章', workspaceId: 'personal' },
      markdown: '檔案內容\n',
    })
  ).data.post.id;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', {
    id,
    text: '讀',
    activePageId: target,
    draft: { pageId: 'other', revision: 'r', markdown: '別頁草稿' },
  });
  expect(sent.status).toBe(200);
});

test('tool runs are recorded; unoffered tools and unexecuted claims are flagged', async () => {
  let target = '';
  const { root, request } = await setup([
    () => call('c1', 'read_note', { id: target }),
    // Not offered: with note tools, edits go through edit_note.
    () => call('c2', 'propose_append', { id: target, markdown: 'x' }),
    (body) => {
      expect(lastTool(body)).toMatchObject({ code: 'tool_not_available' });
      expect(lastTool(body).error).toContain('未執行');
      return { content: '我已經複製了這個 repo，也已修改這篇筆記。' };
    },
  ]);
  target = (
    await request('page', {
      frontmatter: { title: '文章', workspaceId: 'personal' },
      markdown: '內容\n',
    })
  ).data.post.id;
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '複製 repo 並修改' });
  const answer = sent.data.chat.messages[1];
  expect(answer.tools).toEqual([
    expect.objectContaining({
      tool: 'read_note',
      scope: 'notes',
      outcome: 'ok',
      bytes: expect.any(Number),
    }),
    expect.objectContaining({ tool: 'propose_append', outcome: 'rejected' }),
  ]);
  expect(answer.warnings).toHaveLength(2);
  expect(answer.warnings.join()).toContain('複製 repository');
  expect(answer.warnings.join()).toContain('修改或建立筆記');
  // Kept in the chat file and read back.
  const reread = (await request(`chat?id=${id}`)).data.chat.messages[1];
  expect(reread.tools).toEqual(answer.tools);
  expect(reread.warnings).toEqual(answer.warnings);
  const file = await readFile(path.join(root, 'chats', `${id}.mdx`), 'utf8');
  expect(file).not.toContain('內容\\n');
});

test('a tool call written as text is reported, not shown as an answer', async () => {
  const { request } = await setup([
    {
      content:
        '<tool_call>{"name": "inspect_site", "arguments": {}}</tool_call>',
    },
  ]);
  const { id } = (await request('chats', {})).data.chat;
  const sent = await request('send', { id, text: '看網站' });
  expect(sent.status).toBe(200);
  expect(sent.data.chat.messages[1].content).toBe('');
  expect(sent.data.chat.messages[1].error).toMatch(/沒有實際執行/);
});
