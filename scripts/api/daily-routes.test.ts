import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the quick capture routes (`inbox`, `daily`,
// `daily/month`): matching, status codes, bodies and error format as seen on
// the wire, so the routes can move without changing behavior.

const setup = () => startApi({});

test('POST inbox appends to the workspace inbox page and returns it', async () => {
  const f = await setup();
  const added = await f.call(
    'POST',
    '/api/cms/inbox',
    JSON.stringify({ workspaceId: 'personal', text: '買牛奶' })
  );
  expect(added.status).toBe(200);
  expect(added.headers['content-type']).toBe(JSON_TYPE);
  const { post, ...rest } = JSON.parse(added.body);
  expect(rest).toEqual({});
  expect(Object.keys(post).sort()).toMatchInlineSnapshot(`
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
  expect(post.markdown).toContain('買牛奶');
  expect(post.previewUrl).toBe(`/preview?page=${post.id}`);
  const second = await f.raw('POST', '/api/workspace/inbox', {
    workspaceId: 'personal',
    text: '寄信',
  });
  expect(second.post.id).toBe(post.id);
  expect(second.post.markdown).toContain('買牛奶');
  expect(second.post.markdown).toContain('寄信');
  expect({
    'unknown workspace': await f.post('/api/cms/inbox', {
      workspaceId: 'nope',
      text: 'x',
    }),
    'no text': await f.post('/api/cms/inbox', { workspaceId: 'personal' }),
    blank: await f.post('/api/cms/inbox', {
      workspaceId: 'personal',
      text: '  ',
    }),
    '{}': await f.post('/api/cms/inbox', {}),
    broken: await f.post('/api/cms/inbox', '{not json'),
    empty: await f.post('/api/cms/inbox'),
  }).toMatchInlineSnapshot(`
    {
      "blank": {
        "json": {
          "error": "沒有內容",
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
      "no text": {
        "json": {
          "error": "沒有內容",
        },
        "status": 400,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('POST daily answers 201 when it creates the day and 200 when it exists', async () => {
  const f = await setup();
  const created = await f.call(
    'POST',
    '/api/cms/daily',
    JSON.stringify({ workspaceId: 'personal', day: '2026-11-09' })
  );
  expect(created.status).toBe(201);
  expect(created.headers['content-type']).toBe(JSON_TYPE);
  const first = JSON.parse(created.body);
  expect(Object.keys(first)).toEqual(['post', 'created']);
  expect(first.created).toBe(true);
  expect(Object.keys(first.post).sort()).toMatchInlineSnapshot(`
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
  expect(first.post.previewUrl).toBe(`/preview?page=${first.post.id}`);
  expect(first.post.workspaceId).toBe('personal');
  const again = await f.call(
    'POST',
    '/api/workspace/daily',
    JSON.stringify({ workspaceId: 'personal', day: '2026-11-09' })
  );
  expect(again.status).toBe(200);
  expect(JSON.parse(again.body)).toMatchObject({
    created: false,
    post: { id: first.post.id, previewUrl: first.post.previewUrl },
  });
  const month = await f.call(
    'GET',
    '/api/cms/daily/month?workspace=personal&month=2026-11'
  );
  expect(month.status).toBe(200);
  expect(month.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(month.body)).toEqual({
    days: [{ day: '2026-11-09', id: first.post.id, path: first.post.path }],
  });
  expect(
    await f.get('/api/workspace/daily/month?workspace=personal&month=2026-10')
  ).toEqual({ status: 200, json: { days: [] } });
  expect(
    await f.get('/api/cms/daily/month?workspace=blog&month=2026-11')
  ).toEqual({ status: 200, json: { days: [] } });
  expect({
    'unknown workspace': await f.post('/api/cms/daily', {
      workspaceId: 'nope',
      day: '2026-11-09',
    }),
    'no day': await f.post('/api/cms/daily', { workspaceId: 'personal' }),
    'bad day': await f.post('/api/cms/daily', {
      workspaceId: 'personal',
      day: '2026-13-40',
    }),
    '{}': await f.post('/api/cms/daily', {}),
    broken: await f.post('/api/cms/daily', '{not json'),
    empty: await f.post('/api/cms/daily'),
    'month no workspace': await f.get('/api/cms/daily/month?month=2026-11'),
    'month unknown workspace': await f.get(
      '/api/cms/daily/month?workspace=nope&month=2026-11'
    ),
    'month none': await f.get('/api/cms/daily/month?workspace=personal'),
    'month bad': await f.get(
      '/api/cms/daily/month?workspace=personal&month=2026-11-09'
    ),
  }).toMatchInlineSnapshot(`
    {
      "bad day": {
        "json": {
          "error": "Invalid day",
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
      "month bad": {
        "json": {
          "error": "Invalid month",
        },
        "status": 400,
      },
      "month no workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "month none": {
        "json": {
          "error": "Invalid month",
        },
        "status": 400,
      },
      "month unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "no day": {
        "json": {
          "error": "Invalid day",
        },
        "status": 400,
      },
      "unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
    }
  `);
});

test('capture paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['GET', '/api/cms/inbox', undefined],
    ['PUT', '/api/cms/inbox', '{not json'],
    ['POST', '/api/cms/inbox/', '{not json'],
    ['GET', '/api/cms/daily', undefined],
    ['PUT', '/api/cms/daily', '{not json'],
    ['POST', '/api/cms/daily/', '{not json'],
    ['POST', '/api/cms/daily/month', '{not json'],
    ['GET', '/api/cms/daily/month/', undefined],
    ['GET', '/api/cms/daily/nope', undefined],
    ['GET', '/api/workspace/daily/nope', undefined],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
});

test('capture writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of ['inbox', 'daily'])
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
    await f.wire(
      'GET',
      '/api/cms/daily/month?workspace=personal&month=2026-11',
      undefined,
      { Origin: 'http://evil.example' }
    )
  ).toMatchObject({ status: 200 });
});
