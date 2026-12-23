import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the finance routes as the request handler sees them:
// the three receipt routes and the catch-all that hands every other
// `finance/...` path to the finance API. Matching, precedence, status codes,
// headers, bodies and error format are observed on the wire, so the routes
// can move without changing behavior.

const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
// Fixed ids keep recorded bodies identical between runs.
const ACCOUNT = '11111111-1111-4111-8111-111111111111';
const ENTRY = '22222222-2222-4222-8222-222222222222';

async function setup() {
  const f = await startApi({});
  const account = await f.call(
    'POST',
    '/api/cms/finance/accounts',
    JSON.stringify({
      workspace: 'personal',
      id: ACCOUNT,
      name: '錢包',
      currency: 'TWD',
    })
  );
  const created = await f.call(
    'POST',
    '/api/cms/finance/transactions',
    JSON.stringify({
      workspace: 'personal',
      id: ENTRY,
      accountId: ACCOUNT,
      amount: '80',
      kind: 'expense',
      date: '2026-11-06',
      category: '飲食',
    })
  );
  const upload = (query: Record<string, string>, body: Buffer | string = PNG) =>
    f.call(
      'POST',
      `/api/cms/finance/receipts/upload?${new URLSearchParams(query)}`,
      body
    );
  const target = { workspace: 'personal', transactionId: ENTRY };
  return { ...f, account, created, upload, target };
}

test('every other finance path goes to the finance API without caching', async () => {
  const f = await setup();
  for (const answer of [f.account, f.created]) {
    expect(answer.status).toBe(200);
    expect(answer.headers['content-type']).toBe(JSON_TYPE);
    expect(answer.headers['cache-control']).toBe('no-store');
  }
  const snapshot = await f.call(
    'GET',
    '/api/cms/finance?workspace=personal&month=2026-11'
  );
  expect(snapshot.status).toBe(200);
  expect(snapshot.headers['content-type']).toBe(JSON_TYPE);
  expect(snapshot.headers['cache-control']).toBe('no-store');
  const data = JSON.parse(snapshot.body);
  expect(Object.keys(data).sort()).toMatchInlineSnapshot(`
    [
      "accounts",
      "entries",
      "month",
      "sync",
      "totals",
      "watchlist",
    ]
  `);
  expect(data.entries).toMatchObject([{ id: ENTRY }]);
  expect(data.accounts).toMatchObject([{ id: ACCOUNT }]);
  expect(
    (
      await f.wire(
        'GET',
        '/api/workspace/finance?workspace=personal&month=2026-11'
      )
    ).body
  ).toBe(snapshot.body);
  // A trailing slash is still the finance API, and a GET never reads a body.
  expect(
    (await f.call('GET', '/api/cms/finance/export?workspace=personal')).status
  ).toBe(200);
  const answers = {
    'GET finance/': await f.call('GET', '/api/cms/finance/?workspace=personal'),
    'GET unknown': await f.call(
      'GET',
      '/api/cms/finance/nope?workspace=personal'
    ),
    'POST unknown': await f.call(
      'POST',
      '/api/cms/finance/nope',
      JSON.stringify({ workspace: 'personal' })
    ),
    'GET no workspace': await f.call('GET', '/api/cms/finance'),
    'GET unknown workspace': await f.call(
      'GET',
      '/api/cms/finance?workspace=nope'
    ),
    'POST broken': await f.call('POST', '/api/cms/finance/accounts', '{no'),
    'POST empty': await f.call('POST', '/api/cms/finance/accounts'),
    'POST {}': await f.call('POST', '/api/cms/finance/accounts', '{}'),
    // Other methods are refused without reading the body.
    'PUT finance': await f.call('PUT', '/api/cms/finance', '{no'),
    'DELETE accounts': await f.call('DELETE', '/api/cms/finance/accounts'),
    'PATCH nope': await f.call('PATCH', '/api/workspace/finance/nope', '{no'),
  };
  expect(
    Object.fromEntries(
      Object.entries(answers).map(([name, answer]) => [
        name,
        [
          answer.status,
          answer.headers['cache-control'] ?? null,
          JSON.parse(answer.body),
        ],
      ])
    )
  ).toMatchInlineSnapshot(`
    {
      "DELETE accounts": [
        405,
        "no-store",
        {
          "error": "Method not allowed",
        },
      ],
      "GET finance/": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "GET no workspace": [
        400,
        "no-store",
        {
          "error": "Invalid document path",
        },
      ],
      "GET unknown": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "GET unknown workspace": [
        404,
        "no-store",
        {
          "error": "Workspace not found",
        },
      ],
      "PATCH nope": [
        405,
        "no-store",
        {
          "error": "Method not allowed",
        },
      ],
      "POST broken": [
        400,
        "no-store",
        {
          "error": "請求內容不是有效的 JSON。",
        },
      ],
      "POST empty": [
        400,
        "no-store",
        {
          "error": "請求內容不是有效的 JSON。",
        },
      ],
      "POST unknown": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "POST {}": [
        400,
        "no-store",
        {
          "error": "Invalid document path",
        },
      ],
      "PUT finance": [
        405,
        "no-store",
        {
          "error": "Method not allowed",
        },
      ],
    }
  `);
});

test('receipts upload to a transaction, are served immutable and can be removed', async () => {
  const f = await setup();
  const uploaded = await f.upload({ ...f.target, name: '發票.png' });
  expect(uploaded.status).toBe(200);
  expect(uploaded.headers['content-type']).toBe(JSON_TYPE);
  // The receipt routes do not set the finance API's no-store.
  expect(uploaded.headers['cache-control']).toBeUndefined();
  const body = JSON.parse(uploaded.body);
  expect(Object.keys(body)).toMatchInlineSnapshot(`
    [
      "entry",
    ]
  `);
  const [receipt] = body.entry.receipts;
  expect(receipt).toMatchObject({ name: '發票.png', size: PNG.length });
  expect(receipt.file).toMatch(/^[a-f0-9]{64}\.png$/);

  const served = await f.call(
    'GET',
    `/api/cms/finance/receipt?workspace=personal&file=${receipt.file}`
  );
  expect(served.status).toBe(200);
  expect(served.headers).toMatchInlineSnapshot(`
    {
      "cache-control": "private, max-age=31536000, immutable",
      "connection": "close",
      "content-type": "image/png",
      "transfer-encoding": "chunked",
      "x-content-type-options": "nosniff",
    }
  `);
  expect(served.bytes.equals(PNG)).toBe(true);
  expect(
    (
      await f.call(
        'GET',
        `/api/workspace/finance/receipt?workspace=personal&file=${receipt.file}`
      )
    ).bytes.equals(PNG)
  ).toBe(true);

  const removal = { ...f.target, file: receipt.file };
  const removed = await f.call(
    'POST',
    '/api/workspace/finance/receipts/delete',
    JSON.stringify(removal)
  );
  expect(removed.status).toBe(200);
  expect(removed.headers['content-type']).toBe(JSON_TYPE);
  expect(removed.headers['cache-control']).toBeUndefined();
  expect(Object.keys(JSON.parse(removed.body))).toMatchInlineSnapshot(`
    [
      "ok",
    ]
  `);
  expect(
    await f.get(
      `/api/cms/finance/receipt?workspace=personal&file=${receipt.file}`
    )
  ).toMatchInlineSnapshot(`
    {
      "json": {
        "error": "找不到這張收據",
      },
      "status": 404,
    }
  `);
});

test('receipt routes report bad input in the shared error format', async () => {
  const f = await setup();
  const big = Buffer.alloc(10 * 1024 * 1024 + 1);
  const answers = {
    'upload type': await f.upload({ ...f.target, name: 'x.exe' }),
    'upload empty': await f.upload({ ...f.target, name: 'x.png' }, ''),
    'upload too large': await f.upload({ ...f.target, name: 'x.png' }, big),
    'upload unknown transaction': await f.upload({
      workspace: 'personal',
      transactionId: randomUUID().replace(/./g, '0'),
      name: 'x.png',
    }),
    'upload no query': await f.upload({}),
    'read no query': await f.call('GET', '/api/cms/finance/receipt'),
    'read other workspace': await f.call(
      'GET',
      `/api/cms/finance/receipt?workspace=blog&file=${'0'.repeat(64)}.png`
    ),
    'read traversal': await f.call(
      'GET',
      '/api/cms/finance/receipt?workspace=personal&file=..%2F..%2Fsettings.json'
    ),
    'delete {}': await f.call('POST', '/api/cms/finance/receipts/delete', '{}'),
    'delete broken': await f.call(
      'POST',
      '/api/cms/finance/receipts/delete',
      '{no'
    ),
    'delete empty': await f.call('POST', '/api/cms/finance/receipts/delete'),
    'delete unknown': await f.call(
      'POST',
      '/api/cms/finance/receipts/delete',
      JSON.stringify({ ...f.target, file: `${'0'.repeat(64)}.png` })
    ),
  };
  expect(
    Object.fromEntries(
      Object.entries(answers).map(([name, answer]) => [
        name,
        [
          answer.status,
          answer.headers['cache-control'] ?? null,
          JSON.parse(answer.body),
        ],
      ])
    )
  ).toMatchInlineSnapshot(`
    {
      "delete broken": [
        400,
        null,
        {
          "error": "請求內容不是有效的 JSON。",
        },
      ],
      "delete empty": [
        400,
        null,
        {
          "error": "請求內容不是有效的 JSON。",
        },
      ],
      "delete unknown": [
        200,
        null,
        {
          "ok": true,
        },
      ],
      "delete {}": [
        404,
        null,
        {
          "error": "Workspace not found",
        },
      ],
      "read no query": [
        404,
        null,
        {
          "error": "Workspace not found",
        },
      ],
      "read other workspace": [
        404,
        null,
        {
          "error": "找不到這張收據",
        },
      ],
      "read traversal": [
        404,
        null,
        {
          "error": "找不到這張收據",
        },
      ],
      "upload empty": [
        400,
        null,
        {
          "error": "檔案是空的",
        },
      ],
      "upload no query": [
        404,
        null,
        {
          "error": "Workspace not found",
        },
      ],
      "upload too large": [
        413,
        null,
        {
          "error": "收據檔案超過 10 MB",
        },
      ],
      "upload type": [
        415,
        null,
        {
          "error": "收據只接受 JPG、PNG、WebP、GIF 或 PDF",
        },
      ],
      "upload unknown transaction": [
        400,
        null,
        {
          "error": "紀錄 ID 無效",
        },
      ],
    }
  `);
});

test('receipt paths with another method or shape reach the finance API instead', async () => {
  const f = await setup();
  const answers: Record<string, unknown> = {};
  for (const [method, route, payload] of [
    ['GET', '/api/cms/finance/receipts/upload?workspace=personal', undefined],
    ['PUT', '/api/cms/finance/receipts/upload', 'bytes'],
    ['POST', '/api/cms/finance/receipts/upload/', '{no'],
    ['POST', '/api/cms/finance/receipt', '{no'],
    ['POST', '/api/cms/finance/receipt', '{"workspace":"personal"}'],
    ['GET', '/api/cms/finance/receipt/?workspace=personal', undefined],
    ['GET', '/api/cms/finance/receipts/delete?workspace=personal', undefined],
    ['DELETE', '/api/cms/finance/receipts/delete', undefined],
    ['POST', '/api/cms/finance/receipts', '{"workspace":"personal"}'],
  ] as const) {
    const answer = await f.call(method, route, payload);
    answers[`${method} ${route}`] = [
      answer.status,
      answer.headers['cache-control'] ?? null,
      JSON.parse(answer.body),
    ];
  }
  expect(answers).toMatchInlineSnapshot(`
    {
      "DELETE /api/cms/finance/receipts/delete": [
        405,
        "no-store",
        {
          "error": "Method not allowed",
        },
      ],
      "GET /api/cms/finance/receipt/?workspace=personal": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "GET /api/cms/finance/receipts/delete?workspace=personal": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "GET /api/cms/finance/receipts/upload?workspace=personal": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "POST /api/cms/finance/receipt": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "POST /api/cms/finance/receipts": [
        404,
        "no-store",
        {
          "error": "Not found",
        },
      ],
      "POST /api/cms/finance/receipts/upload/": [
        400,
        "no-store",
        {
          "error": "請求內容不是有效的 JSON。",
        },
      ],
      "PUT /api/cms/finance/receipts/upload": [
        405,
        "no-store",
        {
          "error": "Method not allowed",
        },
      ],
    }
  `);
});

test('paths that only start like finance fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['GET', '/api/cms/financex', undefined],
    ['GET', '/api/cms/finances/accounts', undefined],
    ['POST', '/api/cms/finance-x', '{no'],
    ['GET', '/api/cms/Finance', undefined],
    ['GET', '/api/workspace/financex', undefined],
  ] as const) {
    const answer = await f.call(method, route, payload);
    expect(
      {
        status: answer.status,
        type: answer.headers['content-type'],
        body: answer.body,
      },
      `${method} ${route}`
    ).toEqual(NOT_FOUND);
    expect(answer.headers['cache-control'], route).toBeUndefined();
  }
});

test('finance writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const [method, route] of [
    ['POST', 'finance/accounts'],
    ['POST', 'finance/receipts/upload'],
    ['POST', 'finance/receipts/delete'],
    ['PUT', 'finance'],
  ] as const) {
    const answer = await f.call(method, `/api/cms/${route}`, '{no', {
      Origin: 'http://evil.example',
    });
    expect(
      [answer.status, answer.headers['cache-control'], answer.body],
      route
    ).toEqual([
      403,
      undefined,
      '{"error":"Cross-origin writes are not allowed"}',
    ]);
  }
  expect(
    await f.wire(
      'GET',
      '/api/cms/finance?workspace=personal&month=2026-11',
      undefined,
      {
        Origin: 'http://evil.example',
      }
    )
  ).toMatchObject({ status: 200 });
});

test('market history checks the symbol before any request', async () => {
  const f = await startApi({});
  const answer = await f.call('GET', '/api/cms/market/history?symbol=abc');
  expect(answer.status).toBe(400);
  expect(answer.headers['cache-control']).toBe('no-store');
  expect(JSON.parse(answer.body).error).toContain('請輸入四至六位');
});

test('market settings never return the key; the test needs one', async () => {
  const f = await startApi({});
  const saved = process.env.TIINGO_API_KEY;
  delete process.env.TIINGO_API_KEY;
  try {
    const before = await f.call('GET', '/api/cms/market/settings');
    expect(before.status).toBe(200);
    expect(JSON.parse(before.body)).toEqual({
      autoSync: true,
      tiingoKey: 'none',
      lastAuto: null,
      lastBackup: null,
    });
    const test = await f.call('POST', '/api/cms/market/settings/test', '{}');
    expect(test.status).toBe(400);
    expect(JSON.parse(test.body).error).toContain('設定 → 行情');
    const after = await f.call(
      'POST',
      '/api/cms/market/settings',
      JSON.stringify({ tiingoApiKey: 'secretkey123456', autoSync: false })
    );
    expect(after.status).toBe(200);
    expect(after.body).not.toContain('secretkey');
    expect(JSON.parse(after.body)).toEqual({
      autoSync: false,
      tiingoKey: 'settings',
    });
    expect(
      JSON.parse((await f.wire('GET', '/api/workspace/market/settings')).body)
    ).toEqual({
      autoSync: false,
      tiingoKey: 'settings',
      lastAuto: null,
      lastBackup: null,
    });
  } finally {
    if (saved !== undefined) process.env.TIINGO_API_KEY = saved;
  }
});
