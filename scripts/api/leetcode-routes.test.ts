import { afterEach, expect, test, vi } from 'vitest';
import { JSON_TYPE, NOT_FOUND, startApi } from './route-harness';

// Characterization of the LeetCode routes (`leetcode`, `leetcode/daily`,
// `leetcode/import`, `leetcode/run`): matching, status codes, bodies and
// error format as seen on the wire, so the routes can move without changing
// behavior. LeetCode itself is answered by a fake `fetch`.

afterEach(() => vi.unstubAllGlobals());

const QUESTION = {
  questionId: '1',
  questionFrontendId: '1',
  title: 'Two Sum',
  titleSlug: 'two-sum',
  difficulty: 'Easy',
  topicTags: [{ name: 'Array', slug: 'array' }],
  content: '<p>Given an array of integers.</p>',
  codeSnippets: [
    { lang: 'JavaScript', langSlug: 'javascript', code: 'var twoSum;' },
  ],
};

/** The service takes the global `fetch` when the API is created. */
async function setup() {
  const requested: { url: string; slug: unknown }[] = [];
  vi.stubGlobal('fetch', async (input: string | URL, init?: RequestInit) => {
    const sent = JSON.parse(String(init?.body ?? '{}'));
    const slug = sent.variables?.titleSlug;
    requested.push({ url: String(input), slug });
    if (String(sent.query).includes('activeDailyCodingChallengeQuestion'))
      return Response.json({
        data: {
          activeDailyCodingChallengeQuestion: {
            date: '2026-11-11',
            link: '/problems/two-sum/',
            question: QUESTION,
          },
        },
      });
    return Response.json({
      data: { question: slug === 'two-sum' ? QUESTION : null },
    });
  });
  const f = await startApi({});
  return { ...f, requested };
}

test('leetcode/daily answers GET and POST with the daily problem, unwrapped', async () => {
  const f = await setup();
  const daily = await f.call('GET', '/api/cms/leetcode/daily');
  expect(daily.status).toBe(200);
  expect(daily.headers['content-type']).toBe(JSON_TYPE);
  expect(JSON.parse(daily.body)).toMatchInlineSnapshot(`
    {
      "date": "2026-11-11",
      "link": "https://leetcode.com/problems/two-sum/",
      "question": {
        "codeSnippets": [
          {
            "code": "var twoSum;",
            "lang": "JavaScript",
            "langSlug": "javascript",
          },
        ],
        "difficulty": "Easy",
        "lcId": "1",
        "markdown": "Given an array of integers.",
        "tags": [
          "Array",
        ],
        "title": "Two Sum",
        "titleSlug": "two-sum",
        "url": "https://leetcode.com/problems/two-sum/",
      },
    }
  `);
  // POST takes no body: whatever is sent is ignored, even broken JSON.
  for (const [method, route, body] of [
    ['POST', '/api/cms/leetcode/daily', '{not json'],
    ['GET', '/api/workspace/leetcode/daily', undefined],
    ['POST', '/api/workspace/leetcode/daily', undefined],
  ] as const)
    expect((await f.wire(method, route, body)).body, `${method} ${route}`).toBe(
      daily.body
    );
  expect(f.requested).toHaveLength(4);
});

test('POST leetcode looks a question up by url or slug', async () => {
  const f = await setup();
  const found = await f.post('/api/cms/leetcode', {
    url: 'https://leetcode.com/problems/two-sum/',
  });
  expect(found).toMatchInlineSnapshot(`
    {
      "json": {
        "question": {
          "codeSnippets": [
            {
              "code": "var twoSum;",
              "lang": "JavaScript",
              "langSlug": "javascript",
            },
          ],
          "difficulty": "Easy",
          "lcId": "1",
          "markdown": "Given an array of integers.",
          "tags": [
            "Array",
          ],
          "title": "Two Sum",
          "titleSlug": "two-sum",
          "url": "https://leetcode.com/problems/two-sum/",
        },
      },
      "status": 200,
    }
  `);
  expect(await f.post('/api/workspace/leetcode', { slug: 'two-sum' })).toEqual(
    found
  );
  // `url` wins over `slug`.
  expect(
    await f.post('/api/cms/leetcode', { url: 'two-sum', slug: 'other' })
  ).toEqual(found);
  expect(f.requested.map((request) => request.slug)).toEqual([
    'two-sum',
    'two-sum',
    'two-sum',
  ]);
  expect({
    unknown: await f.post('/api/cms/leetcode', { slug: 'nope' }),
    invalid: await f.post('/api/cms/leetcode', { url: 'not a slug!' }),
    '{}': await f.post('/api/cms/leetcode', {}),
    broken: await f.post('/api/cms/leetcode', '{not json'),
    empty: await f.post('/api/cms/leetcode'),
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
      "invalid": {
        "json": {
          "error": "無效的 LeetCode 題目網址或代稱",
        },
        "status": 400,
      },
      "unknown": {
        "json": {
          "error": "找不到此 LeetCode 題目，請確認題號或網址名稱是否正確。",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "請輸入 LeetCode 題目網址或代稱",
        },
        "status": 400,
      },
    }
  `);
});

test('leetcode/import adds the question to the workspace problem database', async () => {
  const f = await setup();
  const database: { id: string } = (
    await f.raw('POST', '/api/cms/database', {
      workspaceId: 'personal',
      title: '題庫',
    })
  ).post;
  const imported = await f.call(
    'POST',
    '/api/cms/leetcode/import',
    JSON.stringify({ workspaceId: 'personal', url: 'two-sum' })
  );
  expect(imported.status).toBe(200);
  expect(imported.headers['content-type']).toBe(JSON_TYPE);
  const result = JSON.parse(imported.body);
  expect(Object.keys(result)).toEqual([
    'post',
    'question',
    'targetDatabase',
    'alreadyExisted',
  ]);
  expect(result.alreadyExisted).toBe(false);
  expect(result.question).toMatchObject({ lcId: '1', titleSlug: 'two-sum' });
  expect(result.post).toMatchObject({
    previewUrl: `/preview?page=${result.post.id}`,
    workspaceId: 'personal',
    frontmatter: {
      title: 'LC-1 Two Sum',
      parentId: database.id,
      published: false,
    },
  });
  expect(result.targetDatabase).toMatchObject({
    id: database.id,
    previewUrl: `/preview?page=${database.id}`,
  });
  const again = JSON.parse(
    (
      await f.wire(
        'POST',
        '/api/workspace/leetcode/import',
        JSON.stringify({
          workspaceId: 'personal',
          url: 'two-sum',
          targetDatabaseId: database.id,
        })
      )
    ).body
  );
  expect(again.alreadyExisted).toBe(true);
  expect(again.post.id).toBe(result.post.id);
  expect(again.post.previewUrl).toBe(result.post.previewUrl);
  expect({
    'no database': await f.post('/api/cms/leetcode/import', {
      workspaceId: 'blog',
      url: 'two-sum',
    }),
    'other database': await f.post('/api/cms/leetcode/import', {
      workspaceId: 'personal',
      url: 'two-sum',
      targetDatabaseId: 'nope',
    }),
    'no url': await f.post('/api/cms/leetcode/import', {
      workspaceId: 'personal',
    }),
    '{}': await f.post('/api/cms/leetcode/import', {}),
    broken: await f.post('/api/cms/leetcode/import', '{not json'),
    empty: await f.post('/api/cms/leetcode/import'),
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
      "no database": {
        "json": {
          "error": "在此工作區中找不到題庫資料庫，請先套用 LeetCode 藍圖或建立資料庫",
        },
        "status": 404,
      },
      "no url": {
        "json": {
          "error": "請輸入 LeetCode 題目網址或代稱",
        },
        "status": 400,
      },
      "other database": {
        "json": {
          "error": "指定的資料庫不存在於此工作區",
        },
        "status": 404,
      },
      "{}": {
        "json": {
          "error": "必須指定工作區 (workspaceId)",
        },
        "status": 400,
      },
    }
  `);
});

test('leetcode/run runs code against the cases and returns the result unwrapped', async () => {
  const f = await setup();
  const cases = [
    { id: '1', name: '範例 1', input: 'a = 1, b = 2', expected: '3' },
    { id: '2', name: '範例 2', input: 'a = 2, b = 2', expected: '5' },
  ];
  const ran = await f.call(
    'POST',
    '/api/cms/leetcode/run',
    JSON.stringify({ code: 'function add(a, b) { return a + b; }', cases })
  );
  expect(ran.status).toBe(200);
  expect(ran.headers['content-type']).toBe(JSON_TYPE);
  const result = JSON.parse(ran.body);
  expect(Object.keys(result).sort()).toMatchInlineSnapshot(`
    [
      "results",
      "totalTimeMs",
    ]
  `);
  expect(
    result.results.map((item: { id: string; passed: boolean }) => [
      item.id,
      item.passed,
    ])
  ).toEqual([
    ['1', true],
    ['2', false],
  ]);
  expect(
    await f.post('/api/workspace/leetcode/run', {
      lang: 'typescript',
      code: 'function add(a: number, b: number) { return a + b; }',
      cases: cases.slice(0, 1),
      timeoutMs: 1500,
    })
  ).toMatchObject({ status: 200 });
  expect({
    'no cases': await f.post('/api/cms/leetcode/run', { code: 'x' }),
    language: await f.post('/api/cms/leetcode/run', {
      lang: 'cobol',
      code: 'x',
      cases,
    }),
    '{}': await f.post('/api/cms/leetcode/run', {}),
    broken: await f.post('/api/cms/leetcode/run', '{not json'),
    empty: await f.post('/api/cms/leetcode/run'),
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
      "language": {
        "json": {
          "error": "目前本機快速執行僅支援 JavaScript、TypeScript 與 Python 3，未支援 cobol",
        },
        "status": 400,
      },
      "no cases": {
        "json": {
          "error": "請至少提供一個測試案例",
        },
        "status": 400,
      },
      "{}": {
        "json": {
          "error": "請輸入欲執行的解題程式碼",
        },
        "status": 400,
      },
    }
  `);
  expect(f.requested).toEqual([]);
});

test('leetcode paths with another method or shape fall through to the API 404', async () => {
  const f = await setup();
  for (const [method, route, payload] of [
    ['PUT', '/api/cms/leetcode/daily', '{not json'],
    ['DELETE', '/api/cms/leetcode/daily', undefined],
    ['GET', '/api/cms/leetcode/daily/', undefined],
    ['GET', '/api/cms/leetcode', undefined],
    ['PUT', '/api/cms/leetcode', '{not json'],
    ['POST', '/api/cms/leetcode/', '{not json'],
    ['GET', '/api/cms/leetcode/import', undefined],
    ['PUT', '/api/cms/leetcode/import', '{not json'],
    ['GET', '/api/cms/leetcode/run', undefined],
    ['PUT', '/api/cms/leetcode/run', '{not json'],
    ['POST', '/api/cms/leetcode/nope', '{not json'],
    ['GET', '/api/workspace/leetcode/nope', undefined],
  ] as const)
    expect(await f.wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
  expect(f.requested).toEqual([]);
});

test('leetcode writes refuse another origin before reading the body', async () => {
  const f = await setup();
  for (const route of [
    'leetcode',
    'leetcode/daily',
    'leetcode/import',
    'leetcode/run',
  ])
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
    await f.wire('GET', '/api/cms/leetcode/daily', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});
