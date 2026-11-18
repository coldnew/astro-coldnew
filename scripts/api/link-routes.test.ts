import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the note history and link routes (`history`,
// `history/version`, `history/restore`, `mentions`, `mentions/link`,
// `backlinks`): matching, status codes, bodies and error format as seen on
// the wire, so the routes can move without changing behavior.

const TARGET = '---\nid: target\ntitle: 牛肉湯\n---\n阿村要排隊。\n';
const MENTION = '---\nid: mention\ntitle: 午餐\n---\n今天吃牛肉湯。\n';
const LINKED =
  '---\nid: linked\ntitle: 清單\n---\n[牛肉湯](page:target) 很好吃。\n';
const setup = () =>
  startApi({
    files: {
      'target.mdx': TARGET,
      'mention.mdx': MENTION,
      'linked.mdx': LINKED,
    },
  });

type Page = { path: string; revision: string; id: string };
const read = async (f: Awaited<ReturnType<typeof setup>>, path: string) =>
  (await f.raw('GET', `/api/cms/post?path=${path}`)).post as Page;

test('history lists checkpoints, reads one version and restores it', async () => {
  const f = await setup();
  expect(await f.get('/api/cms/history?path=target.mdx')).toEqual({
    status: 200,
    json: { versions: [] },
  });
  const page = await read(f, 'target.mdx');
  // Saving keeps the previous text as a checkpoint.
  const saved = await f.raw('POST', '/api/cms/post', {
    path: page.path,
    revision: page.revision,
    frontmatter: { title: '牛肉湯 2' },
    markdown: '改過了。\n',
  });
  const list = await f.call('GET', '/api/workspace/history?path=target.mdx');
  expect(list.status).toBe(200);
  expect(list.headers['content-type']).toBe(JSON_TYPE);
  const { versions } = JSON.parse(list.body);
  expect(Object.keys(JSON.parse(list.body))).toEqual(['versions']);
  expect(versions).toHaveLength(1);
  expect(Object.keys(versions[0]).sort()).toMatchInlineSnapshot(`
    [
      "id",
      "savedAt",
      "size",
      "title",
    ]
  `);
  const version = await f.call(
    'GET',
    `/api/cms/history/version?path=target.mdx&id=${encodeURIComponent(versions[0].id)}`
  );
  expect(version.status).toBe(200);
  expect(Object.keys(JSON.parse(version.body))).toEqual(['version']);
  expect(JSON.parse(version.body).version).toMatchObject({
    markdown: '阿村要排隊。\n',
    frontmatter: { title: '牛肉湯' },
  });
  const restored = await f.call(
    'POST',
    '/api/cms/history/restore',
    JSON.stringify({
      path: 'target.mdx',
      revision: saved.post.revision,
      id: versions[0].id,
    })
  );
  expect(restored.status).toBe(200);
  expect(restored.headers['content-type']).toBe(JSON_TYPE);
  const { post, ...rest } = JSON.parse(restored.body);
  expect(rest).toEqual({});
  expect(post).toMatchObject({
    id: 'target',
    markdown: '阿村要排隊。\n',
    frontmatter: { title: '牛肉湯' },
    previewUrl: '/preview?page=target',
  });
  // Restoring keeps the replaced text as another checkpoint.
  expect(
    (await f.raw('GET', '/api/cms/history?path=target.mdx')).versions
  ).toHaveLength(2);
  expect({
    'list no path': await f.get('/api/cms/history'),
    'list missing': await f.get('/api/cms/history?path=gone.mdx'),
    'version no id': await f.get('/api/cms/history/version?path=target.mdx'),
    'version unknown': await f.get(
      '/api/cms/history/version?path=target.mdx&id=2026-01-01T00-00-00-000Z.mdx'
    ),
    'version bad id': await f.get(
      '/api/cms/history/version?path=target.mdx&id=..%2Fx'
    ),
    'restore stale': await f.post('/api/cms/history/restore', {
      path: 'target.mdx',
      revision: 'stale',
      id: versions[0].id,
    }),
    'restore {}': await f.post('/api/workspace/history/restore', {}),
    'restore broken': await f.post('/api/cms/history/restore', '{no'),
    'restore empty': await f.post('/api/cms/history/restore'),
  }).toMatchInlineSnapshot(`
    {
      "list missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "list no path": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "restore broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "restore empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "restore stale": {
        "json": {
          "error": "Note changed. Reload before restoring.",
        },
        "status": 409,
      },
      "restore {}": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "version bad id": {
        "json": {
          "error": "Invalid version",
        },
        "status": 400,
      },
      "version no id": {
        "json": {
          "error": "Invalid version",
        },
        "status": 400,
      },
      "version unknown": {
        "json": {
          "error": "Invalid version",
        },
        "status": 400,
      },
    }
  `);
});

test('mentions lists unlinked mentions and mentions/link links one', async () => {
  const f = await setup();
  const found = await f.call('GET', '/api/cms/mentions?path=target.mdx');
  expect(found.status).toBe(200);
  expect(found.headers['content-type']).toBe(JSON_TYPE);
  const mentions = JSON.parse(found.body);
  expect(mentions).toEqual({
    targetId: 'target',
    mentions: [
      {
        id: 'mention',
        title: '午餐',
        path: 'mention.mdx',
        revision: expect.stringMatching(/^[0-9a-f]{64}$/),
        workspaceId: 'blog',
        offset: expect.any(Number),
        text: '牛肉湯',
        excerpt: expect.any(String),
      },
    ],
  });
  expect(Object.keys(mentions.mentions[0])).toMatchInlineSnapshot(`
    [
      "id",
      "title",
      "path",
      "revision",
      "workspaceId",
      "offset",
      "text",
      "excerpt",
    ]
  `);
  expect(mentions.mentions[0].excerpt).toContain('牛肉湯');
  expect(
    (await f.wire('GET', '/api/workspace/mentions?path=target.mdx')).body
  ).toBe(found.body);
  const [mention] = mentions.mentions;
  const linked = await f.call(
    'POST',
    '/api/cms/mentions/link',
    JSON.stringify({
      path: mention.path,
      revision: mention.revision,
      offset: mention.offset,
      text: mention.text,
      targetId: 'target',
    })
  );
  expect(linked.status).toBe(200);
  expect(Object.keys(JSON.parse(linked.body))).toEqual(['post']);
  expect(JSON.parse(linked.body).post).toMatchObject({
    id: 'mention',
    previewUrl: '/preview?page=mention',
    retitledLinks: 0,
  });
  expect(JSON.parse(linked.body).post.markdown).toContain('(page:target)');
  expect(await f.get('/api/cms/mentions?path=target.mdx')).toEqual({
    status: 200,
    json: { targetId: 'target', mentions: [] },
  });
  expect({
    'list no path': await f.get('/api/cms/mentions'),
    'list missing': await f.get('/api/cms/mentions?path=gone.mdx'),
    'link stale': await f.post('/api/cms/mentions/link', {
      path: 'linked.mdx',
      revision: 'stale',
    }),
    'link no revision': await f.post('/api/workspace/mentions/link', {
      path: 'linked.mdx',
    }),
    'link moved text': await f.post('/api/cms/mentions/link', {
      ...(await read(f, 'target.mdx')),
      offset: 0,
      text: '別的',
      targetId: 'mention',
    }),
    'link {}': await f.post('/api/cms/mentions/link', {}),
    'link broken': await f.post('/api/cms/mentions/link', '{no'),
    'link empty': await f.post('/api/cms/mentions/link'),
  }).toMatchInlineSnapshot(`
    {
      "link broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "link empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "link moved text": {
        "json": {
          "error": "這段文字已變更，請重新整理",
        },
        "status": 409,
      },
      "link no revision": {
        "json": {
          "error": "頁面已變更，請重新整理",
        },
        "status": 409,
      },
      "link stale": {
        "json": {
          "error": "頁面已變更，請重新整理",
        },
        "status": 409,
      },
      "link {}": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "list missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "list no path": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
    }
  `);
});

test('backlinks lists the pages that link to a page', async () => {
  const f = await setup();
  const links = await f.call('GET', '/api/cms/backlinks?path=target.mdx');
  expect(links.status).toBe(200);
  expect(links.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(links.body)).toMatchInlineSnapshot(`
    {
      "backlinks": [
        {
          "id": "linked",
          "mentions": [
            {
              "excerpt": "牛肉湯 很好吃。",
              "offset": 0,
              "text": "牛肉湯",
            },
          ],
          "path": "linked.mdx",
          "title": "清單",
          "workspaceId": "blog",
        },
      ],
      "unreadable": 0,
    }
  `);
  expect(
    (await f.wire('GET', '/api/workspace/backlinks?path=target.mdx')).body
  ).toBe(links.body);
  expect({
    none: await f.get('/api/cms/backlinks?path=linked.mdx'),
    'no path': await f.get('/api/cms/backlinks'),
    missing: await f.get('/api/cms/backlinks?path=gone.mdx'),
  }).toMatchInlineSnapshot(`
    {
      "missing": {
        "json": {
          "error": "Document not found",
        },
        "status": 404,
      },
      "no path": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "none": {
        "json": {
          "backlinks": [],
          "unreadable": 0,
        },
        "status": 200,
      },
    }
  `);
});

test('history and link paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['POST', '/api/cms/history?path=target.mdx', '{no'],
    ['GET', '/api/cms/history/', undefined],
    ['POST', '/api/cms/history/version', '{no'],
    ['GET', '/api/cms/history/restore', undefined],
    ['PUT', '/api/cms/history/restore', '{no'],
    ['GET', '/api/cms/history/nope', undefined],
    ['POST', '/api/cms/mentions', '{no'],
    ['GET', '/api/cms/mentions/link', undefined],
    ['PUT', '/api/cms/mentions/link', '{no'],
    ['GET', '/api/cms/mentions/', undefined],
    ['POST', '/api/cms/backlinks', '{no'],
    ['GET', '/api/cms/backlinks/', undefined],
    ['DELETE', '/api/cms/backlinks', undefined],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
});

test('history and link writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of ['history/restore', 'mentions/link'])
    expect(
      await f.wire('POST', `/api/cms/${route}`, '{no', {
        Origin: 'http://evil.example',
      }),
      route
    ).toEqual({
      status: 403,
      type: JSON_TYPE,
      body: '{"error":"Cross-origin writes are not allowed"}',
    });
  expect(
    await f.wire('GET', '/api/cms/backlinks?path=target.mdx', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});
