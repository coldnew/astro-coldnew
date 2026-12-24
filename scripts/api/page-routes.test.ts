import { createHash, randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { expect, test } from 'vitest';
import {
  JSON_TYPE,
  NOT_FOUND,
  PASSED_ON,
  scrub,
  startApi,
} from './route-harness';

// Characterization of the page routes (`posts`, `post` GET and POST, `save`,
// `link-renames`, `link-renames/review`): matching, status codes, bodies,
// headers and error format as seen on the wire, so the routes can move
// without changing behavior.

const page = (id: string, title: string, extra = '') =>
  `---\nid: ${id}\ntitle: ${title}\n${extra}---\n${title} 內容。\n`;
const setup = () =>
  startApi({
    files: {
      'alpha.mdx': page('alpha', '甲'),
      'beta.mdx': page('beta', '乙', 'workspaceId: personal\n'),
      'dup-1.mdx': page('dup', '重複一'),
      'dup-2.mdx': page('dup', '重複二'),
    },
  });
type Fixture = Awaited<ReturnType<typeof setup>>;
type Page = { path: string; revision: string; id: string };
const read = async (f: Fixture, path: string) =>
  (await f.raw('GET', `/api/cms/post?path=${path}`)).post as Page;

test('GET posts lists pages with publication state and filters', async () => {
  const f = await setup();
  const all = await f.call('GET', '/api/cms/posts');
  expect(all.status).toBe(200);
  expect(all.headers['content-type']).toBe(JSON_TYPE);
  const { posts } = JSON.parse(all.body);
  expect(Object.keys(JSON.parse(all.body))).toEqual(['posts']);
  expect(
    posts.map((post: { path: string }) => post.path).sort()
  ).toMatchInlineSnapshot(`
    [
      "alpha.mdx",
      "beta.mdx",
      "dup-1.mdx",
      "dup-2.mdx",
    ]
  `);
  const alpha = posts.find((post: Page) => post.id === 'alpha');
  expect(Object.keys(alpha).sort()).toMatchInlineSnapshot(`
    [
      "category",
      "cover",
      "createdAt",
      "date",
      "deletedAt",
      "description",
      "favorite",
      "frontmatter",
      "icon",
      "id",
      "markdown",
      "modifiedAt",
      "order",
      "parentId",
      "path",
      "previewUrl",
      "published",
      "revision",
      "routeId",
      "tags",
      "template",
      "title",
      "updatedDate",
      "workspaceId",
    ]
  `);
  expect(alpha.published).toBe(false);
  expect(alpha.previewUrl).toBe('/preview?page=alpha');
  // The workspace alias, a workspace filter and an id filter.
  const personal = await f.raw(
    'GET',
    '/api/workspace/pages?workspace=personal'
  );
  expect(personal.posts.map((post: Page) => post.id)).toEqual(['beta']);
  const one = await f.raw('GET', '/api/workspace/posts?id=alpha');
  expect(one.posts.map((post: Page) => post.id)).toEqual(['alpha']);
  // The client already has this revision: metadata only.
  const omitted = await f.raw(
    'GET',
    `/api/cms/posts?id=alpha&omitMarkdownAt=${alpha.revision}`
  );
  expect(omitted.posts).toHaveLength(1);
  expect('markdown' in omitted.posts[0]).toBe(false);
  expect(omitted.posts[0].revision).toBe(alpha.revision);
  const stale = await f.raw('GET', '/api/cms/posts?id=alpha&omitMarkdownAt=x');
  expect(stale.posts[0].markdown).toBe('甲 內容。\n');
  // omitMarkdownAt without id keeps every body.
  const unscoped = await f.raw(
    'GET',
    `/api/cms/posts?omitMarkdownAt=${alpha.revision}`
  );
  expect(
    unscoped.posts.every((post: { markdown?: string }) => 'markdown' in post)
  ).toBe(true);
  expect(await f.get('/api/cms/posts?workspace=nope')).toEqual({
    status: 404,
    json: { error: 'Workspace not found' },
  });
});

test('GET post reads by id or path', async () => {
  const f = await setup();
  const byId = await f.call('GET', '/api/cms/post?id=alpha');
  expect(byId.status).toBe(200);
  expect(byId.headers['content-type']).toBe(JSON_TYPE);
  const { post } = JSON.parse(byId.body);
  expect(scrub(post)).toMatchInlineSnapshot(`
    {
      "frontmatter": {
        "id": "alpha",
        "title": "甲",
      },
      "id": "alpha",
      "markdown": "甲 內容。
    ",
      "path": "alpha.mdx",
      "previewUrl": "/preview?page=alpha",
      "revision": "<sha256>",
      "routeId": "alpha",
      "workspaceId": "blog",
    }
  `);
  expect(await f.raw('GET', '/api/workspace/page?path=alpha.mdx')).toEqual({
    post,
  });
  expect({
    'missing id': await f.get('/api/cms/post?id=nope'),
    'duplicate id': await f.get('/api/cms/post?id=dup'),
    'no query': await f.get('/api/cms/post'),
    'empty path': await f.get('/api/cms/post?path='),
    'missing path': await f.get('/api/cms/post?path=nope.mdx'),
    escape: await f.get('/api/cms/post?path=../x.mdx'),
  }).toMatchInlineSnapshot(`
    {
      "duplicate id": {
        "json": {
          "error": "筆記識別碼重複，請先檢查檔案。",
        },
        "status": 409,
      },
      "empty path": {
        "json": {
          "error": "Missing path query parameter",
        },
        "status": 400,
      },
      "escape": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "missing id": {
        "json": {
          "error": "找不到這篇筆記，可能已永久刪除。",
        },
        "status": 404,
      },
      "missing path": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "no query": {
        "json": {
          "error": "Missing path query parameter",
        },
        "status": 400,
      },
    }
  `);
});

test('POST post saves without a receipt, or through the reliable save with a requestId', async () => {
  const f = await setup();
  const alpha = await read(f, 'alpha.mdx');
  const saved = await f.call(
    'POST',
    '/api/cms/post',
    JSON.stringify({
      path: alpha.path,
      revision: alpha.revision,
      frontmatter: { title: '甲' },
      markdown: '改過。\n',
    })
  );
  expect(saved.status).toBe(200);
  expect(saved.headers['content-type']).toBe(JSON_TYPE);
  expect(saved.headers['server-timing']).toBeUndefined();
  const body = JSON.parse(saved.body);
  expect(Object.keys(body)).toEqual(['post']);
  expect(Object.keys(body.post).sort()).toMatchInlineSnapshot(`
    [
      "frontmatter",
      "id",
      "markdown",
      "path",
      "previewUrl",
      "retitledLinks",
      "revision",
      "routeId",
      "workspaceId",
    ]
  `);
  expect(body.post.retitledLinks).toBe(0);
  expect(body.post.previewUrl).toBe('/preview?page=alpha');
  expect(await readFile(path.join(f.pages, 'alpha.mdx'), 'utf8')).toContain(
    '改過。'
  );
  // Creating a page: no path and no revision.
  const created = await f.raw('POST', '/api/workspace/page', {
    frontmatter: { title: '新頁', workspaceId: 'personal' },
    markdown: '新的。\n',
  });
  expect(created.post).toMatchObject({
    workspaceId: 'personal',
    markdown: '新的。\n',
  });
  // With a requestId the reliable save answers a receipt.
  const requestId = randomUUID();
  const current = await read(f, 'alpha.mdx');
  const payload = {
    requestId,
    path: current.path,
    revision: current.revision,
    frontmatter: { title: '甲' },
    markdown: '再改。\n',
  };
  const receipt = await f.call(
    'POST',
    '/api/cms/post',
    JSON.stringify(payload)
  );
  expect(receipt.status).toBe(200);
  expect(receipt.headers['server-timing']).toBeUndefined();
  const receiptBody = JSON.parse(receipt.body);
  expect(Object.keys(receiptBody)).toEqual(['requestId', 'post', 'replayed']);
  expect(receiptBody).toMatchObject({ requestId, replayed: false });
  expect(receiptBody.post.previewUrl).toBe('/preview?page=alpha');
  // The same request again is replayed, not written twice.
  expect(await f.raw('POST', '/api/cms/post', payload)).toMatchObject({
    requestId,
    replayed: true,
    post: { revision: receiptBody.post.revision },
  });
  expect({
    stale: await f.post('/api/cms/post', {
      path: alpha.path,
      revision: alpha.revision,
      frontmatter: {},
      markdown: 'x',
    }),
    'reused requestId': await f.post('/api/cms/post', {
      ...payload,
      markdown: '不同。\n',
    }),
    'bad requestId': await f.post('/api/cms/post', {
      ...payload,
      requestId: 'nope',
    }),
    'offline reference': await f.post('/api/cms/post', {
      frontmatter: { title: 'x' },
      markdown: '![](offline-attachment:00000000-0000-0000-0000-000000000000)',
    }),
    'unknown workspace': await f.post('/api/cms/post', {
      frontmatter: { title: 'x', workspaceId: 'nope' },
      markdown: 'x',
    }),
    broken: await f.post('/api/cms/post', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "bad requestId": {
        "json": {
          "error": "無效的儲存識別碼。",
        },
        "status": 400,
      },
      "broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "offline reference": {
        "json": {
          "error": "離線附件尚未完成，請先上傳並核對附件，再儲存正文。",
        },
        "status": 409,
      },
      "reused requestId": {
        "json": {
          "error": "同一儲存識別碼不能用來送出不同內容，原稿仍保留。",
        },
        "status": 409,
      },
      "stale": {
        "json": {
          "error": "Document changed on disk. Reload before saving.",
        },
        "status": 409,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('POST save runs the reliable save and reports Server-Timing', async () => {
  const f = await setup();
  const alpha = await read(f, 'alpha.mdx');
  const requestId = randomUUID();
  const payload = {
    requestId,
    path: alpha.path,
    revision: alpha.revision,
    frontmatter: { title: '甲' },
    markdown: '存檔。\n',
  };
  const saved = await f.call('POST', '/api/cms/save', JSON.stringify(payload));
  expect(saved.status).toBe(200);
  expect(saved.headers['content-type']).toBe(JSON_TYPE);
  expect(
    String(saved.headers['server-timing']).replace(/dur=[\d.]+/g, 'dur=<n>')
  ).toMatchInlineSnapshot(
    `"note-save;dur=<n>, note-queue;dur=<n>, note-checkpoint;dur=<n>, note-write;dur=<n>, note-receipt;dur=<n>, note-serialization;dur=<n>"`
  );
  const body = JSON.parse(saved.body);
  expect(Object.keys(body)).toEqual(['requestId', 'post', 'replayed']);
  expect(body).toMatchObject({ requestId, replayed: false });
  expect(Object.keys(body.post).sort()).toMatchInlineSnapshot(`
    [
      "frontmatter",
      "id",
      "markdown",
      "path",
      "previewUrl",
      "retitledLinks",
      "revision",
      "routeId",
      "workspaceId",
    ]
  `);
  expect(body.post.previewUrl).toBe('/preview?page=alpha');
  const replay = await f.call(
    'POST',
    '/api/workspace/save',
    JSON.stringify(payload)
  );
  expect(replay.status).toBe(200);
  expect(JSON.parse(replay.body)).toMatchObject({
    requestId,
    replayed: true,
    post: { revision: body.post.revision },
  });
  // The compact receipt: no note text, the hash of what is on disk instead.
  const compact = JSON.parse(
    (
      await f.call(
        'POST',
        '/api/workspace/save',
        JSON.stringify({ ...payload, confirm: 'digest-v1' })
      )
    ).body
  );
  expect(compact.post.markdown).toBeUndefined();
  expect(compact.post.revision).toBe(body.post.revision);
  expect(compact.markdownDigest).toBe(
    createHash('sha256').update(body.post.markdown, 'utf8').digest('hex')
  );
  // A second request built on the old revision conflicts.
  const conflict = await f.call(
    'POST',
    '/api/cms/save',
    JSON.stringify({
      ...payload,
      requestId: randomUUID(),
      markdown: '別處。\n',
    })
  );
  expect(conflict.status).toBe(409);
  expect(conflict.headers['content-type']).toBe(JSON_TYPE);
  expect(conflict.headers['server-timing']).toBeUndefined();
  expect(JSON.parse(conflict.body)).toMatchInlineSnapshot(`
    {
      "code": "NOTE_SAVE_REVISION_CONFLICT",
      "error": "Document changed on disk. Reload before saving.",
    }
  `);
  expect({
    'no requestId': await f.post('/api/cms/save', {
      ...payload,
      requestId: undefined,
    }),
    'reused requestId': await f.post('/api/cms/save', {
      ...payload,
      markdown: '不同。\n',
    }),
    'no frontmatter': await f.post('/api/cms/save', {
      requestId: randomUUID(),
      markdown: 'x',
    }),
    '{}': await f.post('/api/cms/save', {}),
    empty: await f.post('/api/cms/save'),
    broken: await f.post('/api/cms/save', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "empty": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "no frontmatter": {
        "json": {
          "error": "無效的儲存請求。",
        },
        "status": 400,
      },
      "no requestId": {
        "json": {
          "error": "無效的儲存識別碼。",
        },
        "status": 400,
      },
      "reused requestId": {
        "json": {
          "error": "同一儲存識別碼不能用來送出不同內容，原稿仍保留。",
        },
        "status": 409,
      },
      "{}": {
        "json": {
          "error": "無效的儲存識別碼。",
        },
        "status": 400,
      },
    }
  `);
});

test('link-renames lists pending renames and reviews only known ones', async () => {
  const f = await setup();
  const listed = await f.call('GET', '/api/cms/link-renames?workspace=blog');
  expect(listed.status).toBe(200);
  expect(listed.headers['content-type']).toBe(JSON_TYPE);
  expect(listed.body).toBe('{"items":[]}');
  expect(await f.get('/api/workspace/link-renames?workspace=personal')).toEqual(
    { status: 200, json: { items: [] } }
  );
  expect({
    'unknown workspace': await f.get('/api/cms/link-renames?workspace=nope'),
    'no workspace': await f.get('/api/cms/link-renames'),
    'review unknown': await f.post('/api/cms/link-renames/review', {
      workspaceId: 'blog',
      pageId: 'alpha',
      id: randomUUID(),
    }),
    'review unknown workspace': await f.post(
      '/api/workspace/link-renames/review',
      { workspaceId: 'nope', pageId: 'alpha', id: 'x' }
    ),
    'review broken': await f.post('/api/cms/link-renames/review', '{not json'),
  }).toMatchInlineSnapshot(`
    {
      "no workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "review broken": {
        "json": {
          "error": "請求內容不是有效的 JSON。",
        },
        "status": 400,
      },
      "review unknown": {
        "json": {
          "error": "待核對紀錄已變更或不屬於此工作區，請重新讀取。",
        },
        "status": 409,
      },
      "review unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('page routes match only their method and exact path and refuse cross-origin writes', async () => {
  const f = await setup();
  for (const route of ['/api/cms/posts', '/api/cms/link-renames']) {
    expect(await f.wire('POST', route, '{}')).toEqual(NOT_FOUND);
    expect(await f.wire('GET', `${route}/x`)).toEqual(NOT_FOUND);
  }
  for (const route of ['/api/cms/save', '/api/cms/link-renames/review']) {
    expect(await f.wire('GET', route)).toEqual(NOT_FOUND);
    expect(await f.wire('POST', `${route}/x`, '{}')).toEqual(NOT_FOUND);
  }
  for (const route of [
    '/api/cms/post',
    '/api/cms/save',
    '/api/cms/link-renames/review',
  ]) {
    expect(await f.wire('PUT', route, '{}')).toEqual(NOT_FOUND);
    expect(
      await f.wire('POST', route, '{}', { Origin: 'https://evil.example' })
    ).toEqual({
      status: 403,
      type: JSON_TYPE,
      body: '{"error":"Cross-origin writes are not allowed"}',
    });
  }
  // Reads are not origin-checked.
  expect(
    (
      await f.wire('GET', '/api/cms/post?id=alpha', undefined, {
        Origin: 'https://evil.example',
      })
    ).status
  ).toBe(200);
  expect(await f.wire('GET', '/api/posts')).toEqual(PASSED_ON);
});

test('GET posts?markdown=0 lists metadata only; the default keeps bodies', async () => {
  const f = await setup();
  const { posts } = await f.raw('GET', '/api/cms/posts?markdown=0');
  expect(posts.length).toBeGreaterThan(1);
  expect(posts.some((post: { markdown?: string }) => 'markdown' in post)).toBe(
    false
  );
  expect(posts.every((post: { revision?: string }) => post.revision)).toBe(
    true
  );
  const full = await f.raw('GET', '/api/cms/posts');
  expect(
    full.posts.every((post: { markdown?: string }) => 'markdown' in post)
  ).toBe(true);
});

test('GET search ranks page text with snippets and finds text for the sidebar', async () => {
  const f = await startApi({
    files: {
      'alpha.mdx': page('alpha', '甲'),
      'beta.mdx': page('beta', '乙', 'workspaceId: personal\n'),
      'gone.mdx': page('gone', '丙', 'deletedAt: 2026-01-01T00:00:00.000Z\n'),
      'code.mdx':
        '---\nid: code\ntitle: 程式\n---\n說明\n\n```js\nconst tokio_main = 1;\n```\n',
    },
  });
  const ranked = await f.raw('GET', '/api/cms/search?q=%E5%85%A7%E5%AE%B9');
  expect(ranked.results.map((r: { id: string }) => r.id).sort()).toEqual([
    'alpha',
    'beta',
  ]);
  expect(ranked.results[0].snippet.match).toBe('內容');
  const scoped = await f.raw(
    'GET',
    '/api/cms/search?q=%E5%85%A7%E5%AE%B9&workspace=personal'
  );
  expect(scoped.results.map((r: { id: string }) => r.id)).toEqual(['beta']);
  expect((await f.raw('GET', '/api/cms/search?q=tokio_main')).results).toEqual(
    []
  );
  expect(
    (await f.raw('GET', '/api/cms/search?q=tokio_main&code=1')).results.map(
      (r: { id: string }) => r.id
    )
  ).toEqual(['code']);
  const contains = await f.raw(
    'GET',
    '/api/cms/search?mode=contains&q=%E4%B9%99%20%E5%85%A7'
  );
  expect(contains.ids).toEqual(['beta']);
  expect(
    (await f.raw('GET', '/api/cms/search?mode=contains&q=%20')).ids
  ).toEqual([]);
  // The sidebar's trash filter searches deleted pages too.
  expect(
    (await f.raw('GET', '/api/cms/search?mode=contains&q=%E4%B8%99')).ids
  ).toEqual(['gone']);
  expect(await f.get('/api/cms/search?q=x&workspace=nope')).toEqual({
    status: 404,
    json: { error: 'Workspace not found' },
  });
});
