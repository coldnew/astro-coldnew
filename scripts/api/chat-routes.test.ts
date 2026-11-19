import { createServer } from 'node:http';
import path from 'node:path';
import { expect, onTestFinished, test } from 'vitest';
import { createChatStore } from '../chat-store.mjs';
import { JSON_TYPE, NOT_FOUND, scrub, startApi } from './route-harness';

// Characterization of the chat routes (`chats`, `chat` and the
// `chat/<action>` writes): matching, status codes, headers, bodies and error
// format as seen on the wire, so the routes can move without changing
// behavior. The model is a local Chat Completions stand-in.

async function fakeModel() {
  const server = createServer((req, res) => {
    req.resume();
    req.on('end', () => {
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ choices: [{ message: { content: '好。' } }] }));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  onTestFinished(
    () => new Promise<void>((resolve) => server.close(() => resolve()))
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  return `http://127.0.0.1:${address.port}/v1/chat/completions`;
}

async function setup() {
  const f = await startApi({
    files: { 'list.mdx': '---\nid: list\ntitle: 清單\n---\n第一行\n' },
  });
  const created = await f.call('POST', '/api/cms/chats', '{}');
  const id: string = JSON.parse(created.body).chat.id;
  /** Pending proposals, written in the agent's own file format. */
  const seed = () =>
    createChatStore(path.join(f.root, 'chats')).update(id, (chat: object) => ({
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
              pageId: 'list',
              title: '清單',
              markdown: '第二行',
              status: 'pending',
            },
            {
              id: 'p2',
              kind: 'create',
              title: '新頁',
              markdown: '內容',
              status: 'pending',
            },
            {
              id: 'p3',
              kind: 'create',
              title: '不要',
              markdown: 'x',
              status: 'pending',
            },
          ],
        },
      ],
    }));
  return { ...f, created, id, seed };
}

test('chats lists and creates chats; chat reads one', async () => {
  const f = await setup();
  expect(f.created.status).toBe(201);
  expect(f.created.headers['content-type']).toBe(JSON_TYPE);
  expect(f.created.headers['cache-control']).toBeUndefined();
  const { chat, ...rest } = JSON.parse(f.created.body);
  expect(rest).toEqual({});
  expect(Object.keys(chat).sort()).toMatchInlineSnapshot(`
    [
      "createdAt",
      "id",
      "messages",
      "title",
      "updatedAt",
    ]
  `);
  const list = await f.call('GET', '/api/cms/chats');
  expect(list.status).toBe(200);
  expect(list.headers['content-type']).toBe(JSON_TYPE);
  expect(list.headers['cache-control']).toBe('no-store');
  expect(Object.keys(JSON.parse(list.body))).toEqual(['chats']);
  expect(JSON.parse(list.body).chats).toMatchObject([
    { id: f.id, messages: 0 },
  ]);
  expect((await f.wire('GET', '/api/workspace/chats')).body).toBe(list.body);
  const read = await f.call('GET', `/api/cms/chat?id=${f.id}`);
  expect(read.status).toBe(200);
  expect(read.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(read.body)).toEqual({ chat });
  expect((await f.wire('GET', `/api/workspace/chat?id=${f.id}`)).body).toBe(
    read.body
  );
  // The title is trimmed; an empty body, a non-string title and no body at
  // all create an untitled chat.
  expect(
    (await f.raw('POST', '/api/workspace/chats', { title: '  計畫  ' })).chat
      .title
  ).toBe('計畫');
  for (const body of ['{"title":5}', '']) {
    const made = await f.call('POST', '/api/cms/chats', body);
    expect(made.status, body).toBe(201);
    expect(JSON.parse(made.body).chat.title, body).toBe(chat.title);
  }
  expect({
    'chats broken': await f.post('/api/cms/chats', '{not json'),
    'chats null': await f.post('/api/cms/chats', 'null'),
    'chat no id': await f.get('/api/cms/chat'),
    'chat missing': await f.get(
      '/api/cms/chat?id=00000000-0000-4000-8000-000000000000'
    ),
    'chat invalid': await f.get('/api/cms/chat?id=..%2Fx'),
  }).toMatchInlineSnapshot(`
    {
      "chat invalid": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "chat missing": {
        "json": {
          "error": "Chat not found",
        },
        "status": 404,
      },
      "chat no id": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "chats broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "chats null": {
        "json": {
          "error": "請求內容必須是 JSON 物件。",
        },
        "status": 400,
      },
    }
  `);
});

test('chat/rename and chat/delete change one chat', async () => {
  const f = await setup();
  const renamed = await f.call(
    'POST',
    '/api/cms/chat/rename',
    JSON.stringify({ id: f.id, title: '補充' })
  );
  expect(renamed.status).toBe(200);
  expect(renamed.headers['content-type']).toBe(JSON_TYPE);
  expect(renamed.headers['cache-control']).toBeUndefined();
  expect(Object.keys(JSON.parse(renamed.body))).toEqual(['chat']);
  expect(JSON.parse(renamed.body).chat).toMatchObject({
    id: f.id,
    title: '補充',
  });
  // A missing title renames to the empty title.
  expect(
    await f.post('/api/workspace/chat/rename', { id: f.id })
  ).toMatchObject({ status: 200 });
  expect(
    await f.wire('POST', '/api/cms/chat/delete', JSON.stringify({ id: f.id }))
  ).toEqual({
    status: 200,
    type: JSON_TYPE,
    body: '{"ok":true}',
  });
  expect(JSON.parse((await f.wire('GET', '/api/cms/chats')).body)).toEqual({
    chats: [],
  });
  expect({
    'rename gone': await f.post('/api/cms/chat/rename', {
      id: f.id,
      title: 'x',
    }),
    'rename {}': await f.post('/api/cms/chat/rename', {}),
    'rename empty': await f.post('/api/cms/chat/rename'),
    'rename broken': await f.post('/api/cms/chat/rename', '{not json'),
    'delete gone': await f.post('/api/workspace/chat/delete', { id: f.id }),
    'delete {}': await f.post('/api/cms/chat/delete', {}),
    'delete empty': await f.post('/api/cms/chat/delete'),
    'delete broken': await f.post('/api/cms/chat/delete', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "delete broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "delete empty": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "delete gone": {
        "json": {
          "error": "Chat not found",
        },
        "status": 404,
      },
      "delete {}": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "rename broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "rename empty": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "rename gone": {
        "json": {
          "error": "Chat not found",
        },
        "status": 404,
      },
      "rename {}": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
    }
  `);
});

/** The `data:` events of a server-sent event stream, scrubbed. */
const events = (body: string, root: string) =>
  body
    .split('\n\n')
    .filter(Boolean)
    .map((chunk) => {
      expect(chunk.startsWith('data: '), chunk).toBe(true);
      return scrub(JSON.parse(chunk.slice('data: '.length)), root);
    });

test('chat/stream answers through the configured model as server-sent events', async () => {
  const f = await setup();
  const disabled = await f.call(
    'POST',
    '/api/cms/chat/stream',
    JSON.stringify({ id: f.id, text: '你好' })
  );
  expect(disabled.status).toBe(200);
  expect(disabled.headers).toMatchInlineSnapshot(`
    {
      "cache-control": "no-store",
      "connection": "keep-alive",
      "content-type": "text/event-stream; charset=utf-8",
      "transfer-encoding": "chunked",
    }
  `);
  expect(events(disabled.body, f.root)).toMatchInlineSnapshot(`
    [
      {
        "label": "思考中…",
        "type": "status",
      },
      {
        "chat": {
          "createdAt": "<time>",
          "id": "<uuid>",
          "messages": [
            {
              "at": "<time>",
              "content": "你好",
              "role": "user",
            },
            {
              "at": "<time>",
              "content": "",
              "error": "請先在伺服器設定啟用 AI",
              "role": "assistant",
            },
          ],
          "title": "你好",
          "updatedAt": "<time>",
        },
        "type": "done",
      },
    ]
  `);
  const settings = await f.raw('GET', '/api/cms/settings');
  await f.raw('POST', '/api/cms/settings', {
    ...settings,
    enabled: true,
    endpoint: await fakeModel(),
    model: 'fake',
  });
  const sent = await f.call(
    'POST',
    '/api/cms/chat/stream',
    JSON.stringify({ id: f.id, text: '你好' })
  );
  expect(sent.status).toBe(200);
  expect(sent.headers['content-type']).toBe('text/event-stream; charset=utf-8');
  expect(sent.headers['cache-control']).toBe('no-store');
  const streamed = events(sent.body, f.root) as {
    type: string;
    chat?: { title: string; messages: { role: string; content: string }[] };
  }[];
  expect(streamed.map((event) => event.type)).toMatchInlineSnapshot(`
    [
      "status",
      "delta",
      "done",
    ]
  `);
  const done = streamed.at(-1);
  expect(done?.type).toBe('done');
  expect(done?.chat?.title).toBe('你好');
  expect(
    done?.chat?.messages
      .slice(-2)
      .map((message) => [message.role, message.content])
  ).toEqual([
    ['user', '你好'],
    ['assistant', '好。'],
  ]);
  // The workspace alias, a scope, suggest mode and the page context options.
  const alias = await f.call(
    'POST',
    '/api/workspace/chat/stream',
    JSON.stringify({
      id: f.id,
      text: '再一次',
      scope: 'personal',
      mode: 'suggest',
      activePageId: 'list',
      selection: '第一行',
      pageIds: ['list', 5],
    })
  );
  expect(alias.status).toBe(200);
  expect((events(alias.body, f.root) as { type: string }[]).at(-1)?.type).toBe(
    'done'
  );
  // Before the stream starts, errors use the JSON error format.
  expect({
    'unknown scope': await f.post('/api/cms/chat/stream', {
      id: f.id,
      text: 'x',
      scope: 'nope',
    }),
    broken: await f.post('/api/cms/chat/stream', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "unknown scope": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
  // After it starts, errors are `error` events on a 200 stream.
  const streamErrors: Record<string, unknown> = {};
  for (const [name, payload] of [
    ['no text', { id: f.id }],
    ['unknown chat', { id: '00000000-0000-4000-8000-000000000000', text: 'x' }],
    ['{}', {}],
    ['empty', undefined],
  ] as const) {
    const response = await f.call(
      'POST',
      '/api/cms/chat/stream',
      payload === undefined ? undefined : JSON.stringify(payload)
    );
    streamErrors[name] = {
      status: response.status,
      type: response.headers['content-type'],
      events: events(response.body, f.root),
    };
  }
  expect(streamErrors).toMatchInlineSnapshot(`
    {
      "empty": {
        "events": [
          {
            "error": "Invalid chat",
            "type": "error",
          },
        ],
        "status": 200,
        "type": "text/event-stream; charset=utf-8",
      },
      "no text": {
        "events": [
          {
            "error": "請輸入問題",
            "type": "error",
          },
        ],
        "status": 200,
        "type": "text/event-stream; charset=utf-8",
      },
      "unknown chat": {
        "events": [
          {
            "error": "Chat not found",
            "type": "error",
          },
        ],
        "status": 200,
        "type": "text/event-stream; charset=utf-8",
      },
      "{}": {
        "events": [
          {
            "error": "Invalid chat",
            "type": "error",
          },
        ],
        "status": 200,
        "type": "text/event-stream; charset=utf-8",
      },
    }
  `);
});

test('chat/apply and chat/dismiss settle proposals', async () => {
  const f = await setup();
  await f.seed();
  const appended = await f.call(
    'POST',
    '/api/cms/chat/apply',
    JSON.stringify({ id: f.id, proposalId: 'p1' })
  );
  expect(appended.status).toBe(200);
  expect(appended.headers['content-type']).toBe(JSON_TYPE);
  const first = JSON.parse(appended.body);
  expect(Object.keys(first)).toEqual(['post', 'chat']);
  expect(first.post).toMatchObject({
    id: 'list',
    markdown: '第一行\n\n第二行\n',
    previewUrl: '/preview?page=list',
    retitledLinks: 0,
  });
  expect(first.chat.messages[0].proposals[0]).toMatchObject({
    status: 'applied',
    pageId: 'list',
    path: 'list.mdx',
  });
  const created = await f.raw('POST', '/api/workspace/chat/apply', {
    id: f.id,
    proposalId: 'p2',
    workspaceId: 'blog',
  });
  expect(created.post).toMatchObject({
    workspaceId: 'blog',
    markdown: '內容\n',
    frontmatter: { title: '新頁', published: false },
  });
  expect(created.chat.messages[0].proposals[1]).toMatchObject({
    status: 'applied',
    pageId: created.post.id,
  });
  const dismissed = await f.call(
    'POST',
    '/api/cms/chat/dismiss',
    JSON.stringify({ id: f.id, proposalId: 'p3' })
  );
  expect(dismissed.status).toBe(200);
  expect(Object.keys(JSON.parse(dismissed.body))).toEqual(['chat']);
  expect(JSON.parse(dismissed.body).chat.messages[0].proposals[2].status).toBe(
    'dismissed'
  );
  expect({
    'apply again': await f.post('/api/cms/chat/apply', {
      id: f.id,
      proposalId: 'p1',
    }),
    'apply unknown': await f.post('/api/cms/chat/apply', {
      id: f.id,
      proposalId: 'nope',
    }),
    'apply {}': await f.post('/api/cms/chat/apply', {}),
    'apply empty': await f.post('/api/cms/chat/apply'),
    'apply broken': await f.post('/api/cms/chat/apply', '{not json'),
    'dismiss again': await f.post('/api/workspace/chat/dismiss', {
      id: f.id,
      proposalId: 'p3',
    }),
    'dismiss unknown': await f.post('/api/cms/chat/dismiss', {
      id: f.id,
      proposalId: 'nope',
    }),
    'dismiss {}': await f.post('/api/cms/chat/dismiss', {}),
    'dismiss empty': await f.post('/api/cms/chat/dismiss'),
    'dismiss broken': await f.post('/api/cms/chat/dismiss', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "apply again": {
        "json": {
          "error": "這個建議已處理過",
        },
        "status": 409,
      },
      "apply broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "apply empty": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "apply unknown": {
        "json": {
          "error": "找不到這個建議",
        },
        "status": 404,
      },
      "apply {}": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "dismiss again": {
        "json": {
          "error": "這個建議已處理過",
        },
        "status": 409,
      },
      "dismiss broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "dismiss empty": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "dismiss unknown": {
        "json": {
          "error": "找不到這個建議",
        },
        "status": 404,
      },
      "dismiss {}": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
    }
  `);
});

test('chat/apply reports a note that is gone; chat/revert reports unknown changes', async () => {
  const f = await setup();
  await f.seed();
  await createChatStore(path.join(f.root, 'chats')).update(
    f.id,
    (chat: { messages: { proposals: { pageId?: string }[] }[] }) => {
      chat.messages[0].proposals[0].pageId = 'gone';
      return chat;
    }
  );
  expect({
    'apply gone': await f.post('/api/cms/chat/apply', {
      id: f.id,
      proposalId: 'p1',
    }),
    'revert unknown': await f.post('/api/cms/chat/revert', {
      id: f.id,
      changeId: 'nope',
    }),
    'revert alias': await f.post('/api/workspace/chat/revert', {
      id: f.id,
      changeId: 'nope',
    }),
    'revert {}': await f.post('/api/cms/chat/revert', {}),
    'revert empty': await f.post('/api/cms/chat/revert'),
    'revert broken': await f.post('/api/cms/chat/revert', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "apply gone": {
        "json": {
          "error": "找不到要補充的筆記",
        },
        "status": 404,
      },
      "revert alias": {
        "json": {
          "error": "找不到這項修改",
        },
        "status": 404,
      },
      "revert broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "revert empty": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
      "revert unknown": {
        "json": {
          "error": "找不到這項修改",
        },
        "status": 404,
      },
      "revert {}": {
        "json": {
          "error": "Invalid chat",
        },
        "status": 400,
      },
    }
  `);
});

test('chat/apply applies reviewed edits and properties; chat/revert undoes an applied proposal', async () => {
  const f = await startApi({
    files: {
      'list.mdx': '---\nid: list\ntitle: 清單\n---\n第一行\n',
      'locked.mdx': '---\nid: locked\ntitle: 鎖定\nlocked: true\n---\n內容\n',
    },
  });
  const id: string = JSON.parse(
    (await f.call('POST', '/api/cms/chats', '{}')).body
  ).chat.id;
  const revisionOf = async (file: string) =>
    (await f.raw('GET', `/api/cms/post?path=${encodeURIComponent(file)}`)).post
      .revision as string;
  const listRevision = await revisionOf('list.mdx');
  const lockedRevision = await revisionOf('locked.mdx');
  const proposal = (
    pid: string,
    extra: Record<string, unknown>
  ): Record<string, unknown> => ({
    id: pid,
    title: '清單',
    status: 'pending',
    ...extra,
  });
  await createChatStore(path.join(f.root, 'chats')).update(
    id,
    (chat: object) => ({
      ...chat,
      messages: [
        {
          role: 'assistant',
          at: 'a',
          content: '建議修改',
          proposals: [
            proposal('edit', {
              kind: 'edit',
              pageId: 'list',
              revision: listRevision,
              markdown: '第一行（改）\n',
            }),
            proposal('stale', {
              kind: 'edit',
              pageId: 'list',
              revision: 'stale',
              markdown: 'x\n',
            }),
            proposal('locked', {
              kind: 'properties',
              pageId: 'locked',
              revision: lockedRevision,
              frontmatter: { title: '新標題' },
            }),
            proposal('missing', {
              kind: 'edit',
              pageId: 'gone',
              revision: 'r',
              markdown: 'x\n',
            }),
            proposal('diagram', {
              kind: 'diagram',
              pageId: 'list',
              diagram: { id: 'nope' },
            }),
            proposal('diagram-gone', {
              kind: 'diagram',
              pageId: 'gone',
              diagram: { id: 'nope' },
            }),
            proposal('pending', {
              kind: 'append',
              pageId: 'list',
              markdown: 'y',
            }),
          ],
          changes: [
            {
              id: 'reverted-change',
              kind: 'edit',
              pageId: 'list',
              revision: listRevision,
              status: 'reverted',
            },
            {
              id: 'moved-change',
              kind: 'edit',
              pageId: 'list',
              revision: 'old',
              status: 'applied',
            },
          ],
        },
      ],
    })
  );
  const applied = await f.call(
    'POST',
    '/api/cms/chat/apply',
    JSON.stringify({ id, proposalId: 'edit' })
  );
  expect(applied.status).toBe(200);
  expect(applied.headers['content-type']).toBe(JSON_TYPE);
  const body = JSON.parse(applied.body);
  expect(Object.keys(body)).toEqual(['post', 'chat']);
  expect(body.post).toMatchObject({ id: 'list', markdown: '第一行（改）\n' });
  const settled = body.chat.messages[0].proposals[0];
  expect(Object.keys(settled).sort()).toMatchInlineSnapshot(`
    [
      "before",
      "id",
      "kind",
      "markdown",
      "pageId",
      "path",
      "revision",
      "status",
      "title",
    ]
  `);
  expect(settled).toMatchObject({
    status: 'applied',
    pageId: 'list',
    path: 'list.mdx',
    revision: body.post.revision,
  });
  expect({
    'stale edit': await f.post('/api/cms/chat/apply', {
      id,
      proposalId: 'stale',
    }),
    'locked properties': await f.post('/api/cms/chat/apply', {
      id,
      proposalId: 'locked',
    }),
    'missing page': await f.post('/api/cms/chat/apply', {
      id,
      proposalId: 'missing',
    }),
    'missing diagram': await f.post('/api/cms/chat/apply', {
      id,
      proposalId: 'diagram',
    }),
    'diagram page gone': await f.post('/api/cms/chat/apply', {
      id,
      proposalId: 'diagram-gone',
    }),
    'revert pending proposal': await f.post('/api/cms/chat/revert', {
      id,
      proposalId: 'pending',
    }),
    'revert reverted change': await f.post('/api/cms/chat/revert', {
      id,
      changeId: 'reverted-change',
    }),
    'revert changed note': await f.post('/api/cms/chat/revert', {
      id,
      changeId: 'moved-change',
    }),
  }).toMatchInlineSnapshot(`
    {
      "diagram page gone": {
        "json": {
          "error": "找不到要插入圖表的筆記",
        },
        "status": 404,
      },
      "locked properties": {
        "json": {
          "error": "這篇筆記已鎖定，請先解除鎖定",
        },
        "status": 409,
      },
      "missing diagram": {
        "json": {
          "error": "圖表預覽識別碼無效",
        },
        "status": 400,
      },
      "missing page": {
        "json": {
          "error": "找不到要修改的筆記",
        },
        "status": 404,
      },
      "revert changed note": {
        "json": {
          "error": "這篇筆記在 AI 修改後又有變更，無法直接還原；請從「版本紀錄」選擇版本。",
        },
        "status": 409,
      },
      "revert pending proposal": {
        "json": {
          "error": "這項修改尚未套用或已復原",
        },
        "status": 409,
      },
      "revert reverted change": {
        "json": {
          "error": "這項修改已還原",
        },
        "status": 409,
      },
      "stale edit": {
        "json": {
          "error": "筆記在 AI 提出修改後已變更，請請 AI 依最新內容重新修改",
        },
        "status": 409,
      },
    }
  `);
  const reverted = await f.call(
    'POST',
    '/api/cms/chat/revert',
    JSON.stringify({ id, proposalId: 'edit' })
  );
  expect(reverted.status).toBe(200);
  expect(reverted.headers['content-type']).toBe(JSON_TYPE);
  const revertBody = JSON.parse(reverted.body);
  expect(Object.keys(revertBody)).toEqual(['chat']);
  expect(revertBody.chat.messages[0].proposals[0].status).toBe('reverted');
  expect(
    (await f.raw('GET', '/api/cms/post?path=list.mdx')).post.markdown
  ).toBe('第一行\n');
  expect(
    await f.post('/api/workspace/chat/revert', { id, proposalId: 'edit' })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "這項修改尚未套用或已復原",
      },
      "status": 409,
    }
  `);
});

test('unknown chat actions read the body, then fall through to the API 404', async () => {
  const f = await setup();
  for (const route of [
    '/api/cms/chat/nope',
    '/api/cms/chat/',
    '/api/cms/chat/stream/',
    '/api/cms/chat/Stream',
    '/api/cms/chat/send',
    '/api/cms/chat/toString',
    '/api/workspace/chat/nope',
  ]) {
    expect(await f.wire('POST', route, '{}'), route).toEqual(NOT_FOUND);
    // An empty body counts as `{}` here.
    expect(await f.wire('POST', route, ''), route).toEqual(NOT_FOUND);
    expect((await f.wire('POST', route, '{not json')).status, route).toBe(500);
  }
});

test('chat paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['PUT', '/api/cms/chats', '{not json'],
    ['DELETE', '/api/cms/chats', undefined],
    ['GET', '/api/cms/chats/', undefined],
    ['POST', '/api/cms/chat', '{not json'],
    ['DELETE', '/api/cms/chat', undefined],
    ['GET', '/api/cms/chat/', undefined],
    ['GET', '/api/cms/chat/rename', undefined],
    ['GET', '/api/cms/chat/delete', undefined],
    ['GET', '/api/cms/chat/stream', undefined],
    ['GET', '/api/cms/chat/revert', undefined],
    ['GET', '/api/cms/chat/dismiss', undefined],
    ['GET', '/api/cms/chat/apply', undefined],
    ['PUT', '/api/cms/chat/stream', '{not json'],
    ['DELETE', '/api/cms/chat/delete', undefined],
    ['POST', '/api/cms/chatx/stream', '{not json'],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
});

test('chat writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of ['chats', 'chat/stream', 'chat/delete', 'chat/nope'])
    expect(
      await f.wire('POST', `/api/cms/${route}`, '{not json', {
        Origin: 'http://evil.example',
      }),
      route
    ).toEqual({
      status: 403,
      type: JSON_TYPE,
      body: '{"error":"Cross-origin writes are not allowed"}',
    });
  expect(
    await f.wire('GET', '/api/cms/chats', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});

test('chat writes refuse a JSON body that is not an object', async () => {
  const f = await setup();
  const routes = [
    'chats',
    'chat/rename',
    'chat/delete',
    'chat/stream',
    'chat/revert',
    'chat/dismiss',
    'chat/apply',
  ];
  const answers: Record<string, unknown> = {};
  for (const route of routes)
    for (const body of ['null', '[]', '5', '"text"']) {
      const answer = await f.call('POST', `/api/cms/${route}`, body);
      answers[`${route} ${body}`] = [
        answer.status,
        answer.headers['content-type'],
        answer.headers['content-type'] === JSON_TYPE
          ? JSON.parse(answer.body)
          : answer.body,
      ];
    }
  const expected = [400, JSON_TYPE, { error: '請求內容必須是 JSON 物件。' }];
  expect(answers).toEqual(
    Object.fromEntries(Object.keys(answers).map((key) => [key, expected]))
  );
  // Only the chat the setup created exists.
  expect((await f.raw('GET', '/api/cms/chats')).chats).toHaveLength(1);
});
