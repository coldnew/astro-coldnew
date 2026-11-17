import { afterEach, expect, test, vi } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the link card routes (`bookmark`, `github` and the
// `card-cache` report, settings and sweep): matching, status codes, bodies
// and error format as seen on the wire, so the routes can move without
// changing behavior. Outside sites are answered by a fake `fetch`.

afterEach(() => vi.unstubAllGlobals());

const PAGE =
  '<html><head><title>Example page</title><meta property="og:description" content="About it"><meta property="og:site_name" content="Example"></head></html>';

/** The services take the global `fetch` when the API is created. */
function setup() {
  const requested: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input);
    requested.push(url);
    if (url === 'https://example.com/page')
      return new Response(PAGE, {
        headers: { 'Content-Type': 'text/html; charset=utf-8' },
      });
    if (url === 'https://example.com/file.pdf')
      return new Response('%PDF', {
        headers: { 'Content-Type': 'application/pdf' },
      });
    if (url === 'https://api.github.com/repos/owner/repo')
      return Response.json({
        full_name: 'owner/repo',
        private: false,
        description: 'A repository',
        stargazers_count: 12,
        forks_count: 3,
        language: 'TypeScript',
        owner: { login: 'owner', avatar_url: 'https://example.com/a.png' },
      });
    if (url === 'https://api.github.com/repos/owner/missing')
      return new Response('{}', { status: 404 });
    if (url === 'https://example.com/gone')
      return new Response('nope', { status: 410 });
    throw new Error(`Unexpected fetch ${url}`);
  });
  return startApi({ files: { 'note.mdx': 'Note\n' } }).then((f) => ({
    ...f,
    requested,
  }));
}

test('POST bookmark returns the card for a page', async () => {
  const f = await setup();
  const card = await f.call(
    'POST',
    '/api/cms/bookmark',
    JSON.stringify({ url: 'https://example.com/page' })
  );
  expect(card.status).toBe(200);
  expect(card.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(card.body)).toMatchInlineSnapshot(`
    {
      "bookmark": {
        "description": "About it",
        "site": "Example",
        "title": "Example page",
        "url": "https://example.com/page",
      },
    }
  `);
  expect(
    await f.post('/api/workspace/bookmark', {
      url: 'https://example.com/file.pdf',
    })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "bookmark": {
          "description": "",
          "site": "example.com",
          "title": "",
          "url": "https://example.com/file.pdf",
        },
      },
      "status": 200,
    }
  `);
  expect(f.requested).toEqual([
    'https://example.com/page',
    'https://example.com/file.pdf',
  ]);
  expect({
    gone: await f.post('/api/cms/bookmark', {
      url: 'https://example.com/gone',
    }),
    unreachable: await f.post('/api/cms/bookmark', {
      url: 'https://example.com/unknown',
    }),
    relative: await f.post('/api/cms/bookmark', { url: 'example' }),
    scheme: await f.post('/api/cms/bookmark', { url: 'ftp://example.com/' }),
    '{}': await f.post('/api/cms/bookmark', {}),
    broken: await f.post('/api/cms/bookmark', '{not json'),
    empty: await f.post('/api/cms/bookmark'),
    null: await f.post('/api/cms/bookmark', 'null'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "gone": {
        "json": {
          "error": "網站回應 410",
        },
        "status": 502,
      },
      "null": {
        "json": {
          "error": "Cannot read properties of null (reading 'url')",
        },
        "status": 500,
      },
      "relative": {
        "json": {
          "error": "請輸入完整網址（https://…）",
        },
        "status": 400,
      },
      "scheme": {
        "json": {
          "error": "只能建立 http／https 網址的書籤",
        },
        "status": 400,
      },
      "unreachable": {
        "json": {
          "error": "無法連線到這個網址",
        },
        "status": 502,
      },
      "{}": {
        "json": {
          "error": "請輸入完整網址（https://…）",
        },
        "status": 400,
      },
    }
  `);
});

test('POST github returns the repository card without a wrapper object', async () => {
  const f = await setup();
  const card = await f.post('/api/cms/github', {
    url: 'https://github.com/owner/repo',
  });
  expect(card).toMatchInlineSnapshot(`
    {
      "json": {
        "card": {
          "archived": false,
          "avatar": "",
          "description": "A repository",
          "fetchedAt": "<time>",
          "forks": "3",
          "language": "TypeScript",
          "license": "",
          "stars": "12",
          "url": "https://github.com/owner/repo",
        },
        "warning": "作者頭像未能下載；可保留文字卡片，稍後重新讀取。",
      },
      "status": 200,
    }
  `);
  expect(
    await f.post('/api/workspace/github', {
      url: 'https://github.com/owner/repo',
    })
  ).toEqual(card);
  expect({
    missing: await f.post('/api/cms/github', {
      url: 'https://github.com/owner/missing',
    }),
    unreachable: await f.post('/api/cms/github', {
      url: 'https://github.com/owner/unknown',
    }),
    elsewhere: await f.post('/api/cms/github', {
      url: 'https://example.com/owner/repo',
    }),
    '{}': await f.post('/api/cms/github', {}),
    broken: await f.post('/api/cms/github', '{not json'),
    empty: await f.post('/api/cms/github'),
  }).toMatchInlineSnapshot(`
    {
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "elsewhere": {
        "json": {
          "error": "請使用 https://github.com/owner/repository；個人頁、issue 與檔案網址不支援。",
        },
        "status": 400,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "missing": {
        "json": {
          "error": "找不到公開 GitHub repo；私人 repo 不支援。",
        },
        "status": 404,
      },
      "unreachable": {
        "json": {
          "error": "無法連線到 GitHub，或 repo 已搬移；請確認目前網址。",
        },
        "status": 502,
      },
      "{}": {
        "json": {
          "error": "請輸入 GitHub repository 完整網址。",
        },
        "status": 400,
      },
    }
  `);
});

test('card-cache reports, saves its settings and sweeps', async () => {
  const f = await setup();
  const report = await f.call('GET', '/api/cms/card-cache');
  expect(report.status).toBe(200);
  expect(report.headers['content-type']).toBe(JSON_TYPE);
  expect(report.headers['cache-control']).toBeUndefined();
  expect(JSON.parse(report.body)).toMatchInlineSnapshot(`
    {
      "bytes": 0,
      "enabled": true,
      "files": 0,
      "graceDays": 30,
      "lastRemoved": [],
      "lastSweep": null,
      "unused": [],
      "unusedBytes": 0,
    }
  `);
  expect((await f.wire('GET', '/api/workspace/card-cache')).body).toBe(
    report.body
  );
  expect(
    await f.post('/api/cms/card-cache', { graceDays: 7, enabled: false })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "bytes": 0,
        "enabled": false,
        "files": 0,
        "graceDays": 7,
        "lastRemoved": [],
        "lastSweep": null,
        "unused": [],
        "unusedBytes": 0,
      },
      "status": 200,
    }
  `);
  expect(
    await f.post('/api/workspace/card-cache', { enabled: true })
  ).toMatchObject({ status: 200, json: { enabled: true, graceDays: 7 } });
  // Sweeping takes no body: whatever is sent is ignored, even broken JSON.
  const swept = await f.post('/api/cms/card-cache/sweep', '{not json');
  expect(swept).toEqual({
    status: 200,
    json: {
      removed: [],
      report: {
        bytes: 0,
        enabled: true,
        files: 0,
        graceDays: 7,
        lastRemoved: [],
        lastSweep: '<ms>',
        unused: [],
        unusedBytes: 0,
      },
    },
  });
  expect(await f.post('/api/workspace/card-cache/sweep')).toMatchObject({
    status: 200,
    json: { removed: [] },
  });
  expect({
    'bad days': await f.post('/api/cms/card-cache', { graceDays: 5 }),
    '{}': await f.post('/api/cms/card-cache', {}),
    null: await f.post('/api/cms/card-cache', 'null'),
    broken: await f.post('/api/cms/card-cache', '{not json'),
    empty: await f.post('/api/cms/card-cache'),
  }).toMatchInlineSnapshot(`
    {
      "bad days": {
        "json": {
          "error": "保留天數只能是 7、30 或 90 天",
        },
        "status": 400,
      },
      "broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "null": {
        "json": {
          "bytes": 0,
          "enabled": true,
          "files": 0,
          "graceDays": 7,
          "lastRemoved": [],
          "lastSweep": "<ms>",
          "unused": [],
          "unusedBytes": 0,
        },
        "status": 200,
      },
      "{}": {
        "json": {
          "bytes": 0,
          "enabled": true,
          "files": 0,
          "graceDays": 7,
          "lastRemoved": [],
          "lastSweep": "<ms>",
          "unused": [],
          "unusedBytes": 0,
        },
        "status": 200,
      },
    }
  `);
});

test('card paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['GET', '/api/cms/bookmark', undefined],
    ['PUT', '/api/cms/bookmark', '{not json'],
    ['POST', '/api/cms/bookmark/', '{not json'],
    ['POST', '/api/cms/bookmarks', '{not json'],
    ['GET', '/api/cms/github', undefined],
    ['PUT', '/api/cms/github', '{not json'],
    ['POST', '/api/cms/github/', '{not json'],
    ['PUT', '/api/cms/card-cache', '{not json'],
    ['DELETE', '/api/cms/card-cache', undefined],
    ['GET', '/api/cms/card-cache/', undefined],
    ['GET', '/api/cms/card-cache/sweep', undefined],
    ['PUT', '/api/cms/card-cache/sweep', '{not json'],
    ['POST', '/api/cms/card-cache/sweep/', '{not json'],
    ['POST', '/api/cms/card-cache/nope', '{not json'],
    ['GET', '/api/workspace/card-cache/nope', undefined],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
  expect(f.requested).toEqual([]);
});

test('card writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of ['bookmark', 'github', 'card-cache', 'card-cache/sweep'])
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
    await f.wire('GET', '/api/cms/card-cache', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});
