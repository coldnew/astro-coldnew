import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the database routes (`database`, `database/csv` and the
// `database/<action>` writes): matching, status codes, headers, bodies and
// error format as seen on the wire, so the routes can move without changing
// behavior.

type Post = { id: string; path: string; revision: string };

async function setup() {
  const f = await startApi({});
  const created = await f.call(
    'POST',
    '/api/cms/database',
    JSON.stringify({ workspaceId: 'personal', title: '讀書清單' })
  );
  const database: Post = JSON.parse(created.body).post;
  return { ...f, created, database };
}

test('POST database creates a database page; GET database returns schema and rows', async () => {
  const f = await setup();
  expect(f.created.status).toBe(201);
  expect(f.created.headers['content-type']).toBe(JSON_TYPE);
  expect(f.created.headers['cache-control']).toBeUndefined();
  const { post, ...rest } = JSON.parse(f.created.body);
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
  expect(post).toMatchObject({
    path: '讀書清單.mdx',
    frontmatter: { title: '讀書清單' },
    workspaceId: 'personal',
    previewUrl: `/preview?page=${post.id}`,
    retitledLinks: 0,
  });
  const read = await f.call('GET', `/api/cms/database?id=${post.id}`);
  expect(read.status).toBe(200);
  expect(read.headers['content-type']).toBe(JSON_TYPE);
  expect(read.headers['cache-control']).toBe('no-store');
  const data = JSON.parse(read.body);
  expect(Object.keys(data).sort()).toMatchInlineSnapshot(`
    [
      "database",
      "recovery",
      "related",
      "rows",
      "schema",
    ]
  `);
  expect(data.rows).toEqual([]);
  expect(data.schema.properties.map((p: { name: string }) => p.name)).toEqual([
    '狀態',
    '標籤',
    '日期',
  ]);
  const alias = await f.call('GET', `/api/workspace/database?id=${post.id}`);
  expect(alias.body).toBe(read.body);
  expect(
    await f.post('/api/workspace/database', { workspaceId: 'personal' })
  ).toMatchObject({
    status: 201,
    json: { post: { frontmatter: { title: '未命名資料庫' } } },
  });
});

test('database/row, cell, schema and import change the database and return the saved page', async () => {
  const f = await setup();
  const id = f.database.id;
  const row = await f.call(
    'POST',
    '/api/cms/database/row',
    JSON.stringify({ id, title: 'DDIA', values: { 狀態: '進行中' } })
  );
  expect(row.status).toBe(200);
  expect(row.headers['content-type']).toBe(JSON_TYPE);
  const added: Post & { frontmatter: Record<string, unknown> } = JSON.parse(
    row.body
  ).post;
  expect(Object.keys(JSON.parse(row.body))).toEqual(['post']);
  expect(added.frontmatter).toMatchObject({
    title: 'DDIA',
    parentId: id,
    properties: { 狀態: '進行中' },
  });
  const cell = await f.post('/api/workspace/database/cell', {
    path: added.path,
    revision: added.revision,
    property: '日期',
    value: '2026-11-07',
  });
  expect(cell).toMatchObject({
    status: 200,
    json: {
      post: {
        path: added.path,
        frontmatter: { properties: { 狀態: '進行中', 日期: '2026-11-07' } },
      },
    },
  });
  expect(
    await f.post('/api/cms/database/cell', {
      path: added.path,
      revision: 'stale',
      property: '日期',
      value: '2026-11-08',
    })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "這一列已變更，請重新整理",
      },
      "status": 409,
    }
  `);
  const schema = await f.post('/api/cms/database/schema', {
    id,
    action: { type: 'rename', from: '狀態', to: '進度' },
  });
  expect(schema.status).toBe(200);
  expect(
    (
      schema.json as {
        post: { frontmatter: { database: { properties: { name: string }[] } } };
      }
    ).post.frontmatter.database.properties.map((p) => p.name)
  ).toEqual(['進度', '標籤', '日期']);
  // Without an action the schema route answers with the service's own error.
  expect(
    await f.post('/api/cms/database/schema', { id })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "不支援的動作",
      },
      "status": 400,
    }
  `);
  const imported = await f.post('/api/cms/database/import', {
    id,
    csv: '名稱,進度\nSICP,完成\n',
  });
  expect(imported.status).toBe(200);
  expect(Object.keys(imported.json as object)).toEqual(['post']);
  expect(
    Object.keys((imported.json as { post: object }).post).sort()
  ).toMatchInlineSnapshot(`
    [
      "added",
      "created",
      "skipped",
    ]
  `);
  const data = JSON.parse(
    (await f.wire('GET', `/api/cms/database?id=${id}`)).body
  );
  expect(data.rows.map((item: { title: string }) => item.title).sort()).toEqual(
    ['DDIA', 'SICP']
  );
  expect(
    await f.post('/api/cms/database/review', { id, operationId: 'nope' })
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "無效的資料庫操作紀錄",
      },
      "status": 400,
    }
  `);
});

test('GET database/csv downloads the rows as an attachment', async () => {
  const f = await setup();
  const id = f.database.id;
  await f.post('/api/cms/database/row', {
    id,
    title: 'DDIA',
    values: { 狀態: '進行中' },
  });
  const csv = await f.call('GET', `/api/cms/database/csv?id=${id}`);
  expect(csv.status).toBe(200);
  expect(csv.headers).toMatchInlineSnapshot(`
    {
      "cache-control": "no-store",
      "connection": "close",
      "content-disposition": "attachment; filename*=UTF-8''%E8%AE%80%E6%9B%B8%E6%B8%85%E5%96%AE.csv",
      "content-type": "text/csv; charset=utf-8",
      "transfer-encoding": "chunked",
    }
  `);
  expect(csv.body).toMatchInlineSnapshot(`
    "﻿名稱,狀態,標籤,日期
    DDIA,進行中,,
    "
  `);
  const view = await f.call(
    'GET',
    `/api/workspace/database/csv?id=${id}&view=nope`
  );
  expect(view.body).toBe(csv.body);
  expect(await f.get('/api/cms/database/csv')).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "找不到這個資料庫",
      },
      "status": 404,
    }
  `);
  expect(
    await f.get('/api/cms/database/csv?id=missing')
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "找不到這個資料庫",
      },
      "status": 404,
    }
  `);
});

test('database routes report bad input in the shared error format', async () => {
  const f = await setup();
  const attempts: Record<string, unknown> = {
    'get no id': await f.get('/api/cms/database'),
    'get missing': await f.get('/api/cms/database?id=missing'),
    'create unknown workspace': await f.post('/api/cms/database', {
      workspaceId: 'nope',
    }),
    'create {}': await f.post('/api/cms/database', {}),
    'create broken': await f.post('/api/cms/database', '{not json'),
    'create empty': await f.post('/api/cms/database'),
  };
  for (const action of ['row', 'cell', 'schema', 'import', 'review', 'nope']) {
    attempts[`${action} {}`] = await f.post(`/api/cms/database/${action}`, {});
    attempts[`${action} broken`] = await f.post(
      `/api/cms/database/${action}`,
      '{not json'
    );
  }
  expect(attempts).toMatchInlineSnapshot(`
    {
      "cell broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "cell {}": {
        "json": {
          "error": "Invalid document path",
        },
        "status": 400,
      },
      "create broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "create empty": {
        "json": {
          "error": "Unexpected end of JSON input",
        },
        "status": 500,
      },
      "create unknown workspace": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "create {}": {
        "json": {
          "error": "Workspace not found",
        },
        "status": 404,
      },
      "get missing": {
        "json": {
          "error": "找不到這個資料庫",
        },
        "status": 404,
      },
      "get no id": {
        "json": {
          "error": "找不到這個資料庫",
        },
        "status": 404,
      },
      "import broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "import {}": {
        "json": {
          "error": "找不到這個資料庫",
        },
        "status": 404,
      },
      "nope broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "nope {}": {
        "json": {
          "error": "Not found",
        },
        "status": 404,
      },
      "review broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "review {}": {
        "json": {
          "error": "無效的資料庫操作紀錄",
        },
        "status": 400,
      },
      "row broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "row {}": {
        "json": {
          "error": "找不到這個資料庫",
        },
        "status": 404,
      },
      "schema broken": {
        "json": {
          "error": "Expected property name or '}' in JSON at position 1 (line 1 column 2)",
        },
        "status": 500,
      },
      "schema {}": {
        "json": {
          "error": "找不到這個資料庫",
        },
        "status": 404,
      },
    }
  `);
});

test('unknown database actions answer 404 only after reading a JSON body', async () => {
  const f = await setup();
  for (const route of [
    '/api/cms/database/nope',
    '/api/cms/database/',
    '/api/cms/database/row/',
    '/api/cms/database/Row',
    '/api/cms/database/csv',
    '/api/cms/database/toString',
    '/api/workspace/database/nope',
  ]) {
    expect(await f.wire('POST', route, '{}'), route).toEqual(NOT_FOUND);
    expect((await f.wire('POST', route, '')).status, route).toBe(500);
  }
});

test('database paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['PUT', '/api/cms/database', '{}'],
    ['DELETE', '/api/cms/database', undefined],
    ['PUT', '/api/cms/database/row', '{not json'],
    ['GET', '/api/cms/database/row', undefined],
    ['GET', '/api/cms/database/cell', undefined],
    ['GET', '/api/cms/database/schema', undefined],
    ['GET', '/api/cms/database/import', undefined],
    ['GET', '/api/cms/database/review', undefined],
    ['GET', '/api/cms/database/', undefined],
    ['GET', '/api/cms/database/csv/', undefined],
    ['DELETE', '/api/cms/database/csv', undefined],
    ['GET', '/api/cms/databases', undefined],
    ['POST', '/api/cms/databases', '{not json'],
    ['POST', '/api/cms/databasex/row', '{not json'],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
});

test('database writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of ['database', 'database/row', 'database/nope'])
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
    await f.wire('GET', `/api/cms/database?id=${f.database.id}`, undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});
