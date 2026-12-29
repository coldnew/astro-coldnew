import { afterEach, expect, test, vi } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the quick capture routes (`inbox`, `daily`,
// `daily/month`): matching, status codes, bodies and error format as seen on
// the wire, so the routes can move without changing behavior.

const setup = () => startApi({});

// Days in these tests are written on the day after, so no 補寫 note.
afterEach(() => vi.useRealTimers());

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
  expect(Object.keys(first)).toEqual(['post', 'created', 'blank']);
  expect(first.created).toBe(true);
  // Nothing written yet, so the diary opens it for writing.
  expect(first.blank).toBe(true);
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
  await f.call(
    'POST',
    '/api/cms/daily/photos',
    JSON.stringify({
      workspaceId: 'personal',
      day: '2026-11-09',
      urls: ['./a.jpg'],
    })
  );
  const written = await f.call(
    'POST',
    '/api/cms/daily',
    JSON.stringify({ workspaceId: 'personal', day: '2026-11-09' })
  );
  expect(JSON.parse(written.body).blank).toBe(false);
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

test('daily same-day lists written days across years for the diary', async () => {
  const f = await setup();
  const write = (day: string, markdown: string) =>
    f.raw('POST', '/api/workspace/page', {
      frontmatter: { title: day, workspaceId: 'personal', daily: day },
      markdown,
    });
  await write('2024-12-24', '那年的平安夜。\n');
  await write('2025-12-24', '去年的平安夜。\n');
  await write('2025-12-25', '聖誕節。\n\n![平安](tree.png)\n');
  // Only opened, nothing written: not a year in the ring.
  await f.raw('POST', '/api/workspace/daily', {
    workspaceId: 'personal',
    day: '2026-12-24',
  });
  const same = await f.raw(
    'GET',
    '/api/workspace/daily/same-day?workspace=personal&date=12-24'
  );
  expect(
    same.entries.map((entry: { day: string; markdown: string }) => [
      entry.day,
      entry.markdown,
    ])
  ).toEqual([
    ['2025-12-24', '去年的平安夜。\n'],
    ['2024-12-24', '那年的平安夜。\n'],
  ]);
  const found = await f.raw(
    'GET',
    `/api/workspace/daily/search?workspace=personal&q=${encodeURIComponent('平安')}`
  );
  expect(found.entries.map((entry: { day: string }) => entry.day)).toEqual([
    '2025-12-24',
    '2024-12-24',
  ]);
  expect(
    (
      await f.raw(
        'GET',
        '/api/workspace/daily/search?workspace=personal&q=tree'
      )
    ).entries
  ).toEqual([]);
  expect(
    (await f.raw('GET', '/api/workspace/daily/search?workspace=personal&q=+'))
      .entries
  ).toEqual([]);
  expect(
    (
      await f.raw(
        'GET',
        '/api/workspace/daily/range?workspace=personal&from=2025-12-01&to=2025-12-31'
      )
    ).entries.map((entry: { day: string }) => entry.day)
  ).toEqual(['2025-12-25', '2025-12-24']);
  expect(
    (
      await f.call(
        'GET',
        '/api/cms/daily/range?workspace=personal&from=2025-12&to=2025-12-31'
      )
    ).status
  ).toBe(400);
  const bad = await f.call(
    'GET',
    '/api/cms/daily/same-day?workspace=personal&date=1224'
  );
  expect(bad.status).toBe(400);
  expect(
    (await f.call('GET', '/api/cms/daily/same-day?workspace=nope&date=12-24'))
      .status
  ).toBe(404);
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

test('POST inbox/file stores a photo or file and adds it to the inbox', async () => {
  const { createHash } = await import('node:crypto');
  const { readFile } = await import('node:fs/promises');
  const path = await import('node:path');
  const f = await setup();
  const photo = Buffer.from('jpeg bytes');
  const digest = createHash('sha256').update(photo).digest('hex');
  const added = await f.call(
    'POST',
    `/api/workspace/inbox/file?workspaceId=personal&name=${encodeURIComponent('IMG "1".jpg')}&text=${encodeURIComponent('收據')}`,
    photo
  );
  expect(added.status).toBe(200);
  const post = JSON.parse(added.body).post;
  expect(post.markdown).toContain(
    `收據\n\n![IMG 1.jpg](/blog/_inbox/${digest}.jpg)`
  );
  expect(await readFile(path.join(f.pages, '_inbox', `${digest}.jpg`))).toEqual(
    photo
  );
  const pdf = await f.call(
    'POST',
    '/api/cms/inbox/file?workspaceId=personal&name=report.pdf',
    Buffer.from('%PDF')
  );
  expect(JSON.parse(pdf.body).post.markdown).toMatch(
    /<Pdf src="\/blog\/_inbox\/[a-f0-9]{64}\.pdf" \/>/
  );
  const zip = await f.call(
    'POST',
    '/api/cms/inbox/file?workspaceId=personal&name=data.zip',
    Buffer.from('PK')
  );
  expect(JSON.parse(zip.body).post.markdown).toMatch(
    /<File src="\/blog\/_inbox\/[a-f0-9]{64}\.zip" name="data\.zip" size="2" \/>/
  );
  const status = async (route: string, body = Buffer.from('x')) =>
    (await f.call('POST', route, body)).status;
  expect({
    heic: await status('/api/cms/inbox/file?workspaceId=personal&name=a.heic'),
    exe: await status('/api/cms/inbox/file?workspaceId=personal&name=a.exe'),
    empty: await status(
      '/api/cms/inbox/file?workspaceId=personal&name=a.jpg',
      Buffer.alloc(0)
    ),
    'unknown workspace': await status(
      '/api/cms/inbox/file?workspaceId=nope&name=a.jpg'
    ),
  }).toEqual({ heic: 415, exe: 415, empty: 400, 'unknown workspace': 404 });
});

test('diary search combines #tags, words and years; tags lists them by use', async () => {
  const f = await setup();
  const write = (day: string, markdown: string) =>
    f.raw('POST', '/api/workspace/page', {
      frontmatter: { title: day, workspaceId: 'personal', daily: day },
      markdown,
    });
  await write('2024-04-02', '#旅行 京都的櫻花。\n');
  await write('2025-04-03', '#旅行 #美食 京都拉麵。\n');
  await write('2025-06-01', '在家煮 #美食。說到旅行。\n');
  const days = async (q: string) =>
    (
      await f.raw(
        'GET',
        `/api/workspace/daily/search?workspace=personal&q=${encodeURIComponent(q)}`
      )
    ).entries.map((entry: { day: string }) => entry.day);
  expect(await days('#旅行')).toEqual(['2025-04-03', '2024-04-02']);
  expect(await days('#旅行 京都 2024')).toEqual(['2024-04-02']);
  expect(await days('旅行')).toEqual([
    '2025-06-01',
    '2025-04-03',
    '2024-04-02',
  ]);
  expect(
    (await f.raw('GET', '/api/workspace/daily/tags?workspace=personal')).tags
  ).toEqual([
    { tag: '旅行', days: 2 },
    { tag: '美食', days: 2 },
  ]);
});

test('POST daily/photos adds photos to the end of another day, making it', async () => {
  const f = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 21, 12) });
  const added = await f.post('/api/cms/daily/photos', {
    workspaceId: 'personal',
    day: '2026-12-20',
    urls: ['./a.jpg', './b.jpg'],
  });
  expect(added.status).toBe(200);
  expect(added.json.post.frontmatter.daily).toBe('2026-12-20');
  expect(added.json.post.markdown).toBe('![](./a.jpg)\n\n![](./b.jpg)\n');
  const again = await f.post('/api/cms/daily/photos', {
    workspaceId: 'personal',
    day: '2026-12-20',
    urls: ['./c.jpg'],
  });
  expect(again.json.post.markdown).toBe(
    '![](./a.jpg)\n\n![](./b.jpg)\n\n![](./c.jpg)\n'
  );
  expect(again.json.post.path).toBe(added.json.post.path);
  for (const urls of [
    [],
    ['../x.jpg'],
    ['a/../../x.jpg'],
    ['/etc/x.jpg'],
    ['./a.jpg) <script>'],
    'a.jpg',
  ])
    expect(
      (
        await f.post('/api/cms/daily/photos', {
          workspaceId: 'personal',
          day: '2026-12-20',
          urls,
        })
      ).status,
      JSON.stringify(urls)
    ).toBe(400);
});

test('POST daily/append adds a timed message once, escaping MDX', async () => {
  const f = await setup();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 21, 12) });
  const body = {
    workspaceId: 'personal',
    day: '2026-12-20',
    time: '21:05',
    text: '吃了 <拉麵> {好吃}',
    urls: ['./r.jpg'],
  };
  const added = await f.post('/api/cms/daily/append', body);
  expect(added.status).toBe(201);
  expect(added.json.added).toBe(true);
  expect(added.json.post.markdown).toBe(
    '21:05 吃了 \\<拉麵> \\{好吃\\}\n\n![](./r.jpg)\n'
  );
  const retry = await f.post('/api/cms/daily/append', body);
  expect([retry.status, retry.json.added]).toEqual([200, false]);
  // A photo from the phone keeps its offline address until it uploads.
  const offline = `/blog/_offline/p1/${'a'.repeat(64)}.jpg`;
  const photo = await f.post('/api/cms/daily/append', {
    ...body,
    text: '',
    urls: [offline],
  });
  expect(photo.status).toBe(201);
  // The harness masks hashes in responses.
  expect(photo.json.post.markdown).toContain(
    '![](/blog/_offline/p1/<sha256>.jpg)'
  );
  for (const bad of [
    { ...body, text: '', urls: [] },
    { ...body, urls: ['../x.jpg'] },
    { ...body, urls: ['/blog/_offline/p1/x.jpg'] },
    { ...body, urls: ['/etc/passwd'] },
    { ...body, time: '25:00' },
    { ...body, day: '2999-01-01' },
  ])
    expect(
      (await f.post('/api/cms/daily/append', bad)).status,
      JSON.stringify(bad)
    ).toBe(400);
});

test('the diary AI tab reads only diary workspaces', async () => {
  const f = await setup();
  const notes = await f.call('GET', '/api/cms/daily/chats?workspace=personal');
  expect([notes.status, JSON.parse(notes.body).error]).toEqual([
    403,
    '只有日記工作區可以和 AI 聊日記',
  ]);
  const asked = await f.call(
    'POST',
    '/api/cms/daily/chats/ask',
    JSON.stringify({ workspaceId: 'personal', question: '拉麵' })
  );
  expect(asked.status).toBe(403);
  expect(
    (await f.call('GET', '/api/cms/daily/chats?workspace=nope')).status
  ).toBe(404);
});
