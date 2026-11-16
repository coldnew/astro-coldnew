import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, request as httpRequest } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';

// Characterization of the index routes (`index/tasks`, `index/task`,
// `index/page`): matching, status codes, headers, bodies and error format as
// seen on the wire, so the routes can move without changing behavior.

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

const PLAN =
  '---\nid: plan\ntitle: Plan\n---\n## 本週\n\n- [ ] 寄信 <Date value="2026-11-09" />\n- [x] 開會\n';
const JSON_TYPE = 'application/json; charset=utf-8';
// What the test server answers when the handler calls next().
const PASSED_ON = { status: 418, type: undefined, body: 'next' };
const NOT_FOUND = {
  status: 404,
  type: JSON_TYPE,
  body: '{"error":"Not found"}',
};

async function setup() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'index-api-routes-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(path.join(pages, 'plan.mdx'), PLAN);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  cleanups.push(async () => api.close());
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = PASSED_ON.status;
      res.end(PASSED_ON.body);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () => new Promise<void>((resolve) => server.close(() => resolve()))
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const host = `127.0.0.1:${address.port}`;
  // Raw HTTP so the exact bytes, header names and status are visible.
  const call = (
    method: string,
    route: string,
    body?: string,
    headers: Record<string, string> = {}
  ) =>
    new Promise<{
      status: number;
      type: string | undefined;
      body: string;
      headers: string[];
    }>((resolve, reject) => {
      const outgoing = httpRequest(
        {
          host: '127.0.0.1',
          port: address.port,
          method,
          path: route,
          headers: { Connection: 'close', ...headers },
        },
        (response) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () =>
            resolve({
              status: response.statusCode ?? 0,
              type: response.headers['content-type'],
              body: Buffer.concat(chunks).toString('utf8'),
              headers: Object.keys(response.headers).sort(),
            })
          );
        }
      );
      outgoing.on('error', reject);
      outgoing.end(body);
    });
  const wire = async (...args: Parameters<typeof call>) => {
    const { status, type, body } = await call(...args);
    return { status, type, body };
  };
  return { pages, host, call, wire };
}

const TASKS_OPEN = {
  tasks: [
    {
      text: '寄信',
      checked: false,
      line: 3,
      due: '2026-11-09',
      pageId: 'plan',
      path: 'plan.mdx',
      revision: expect.stringMatching(/^[0-9a-f]{64}$/),
      title: 'Plan',
      workspaceId: 'blog',
    },
  ],
};

test('GET index/tasks answers under both API prefixes with identical JSON', async () => {
  const { call, wire } = await setup();
  const cms = await call('GET', '/api/cms/index/tasks');
  expect(cms.status).toBe(200);
  expect(cms.type).toBe(JSON_TYPE);
  expect(cms.headers).toEqual([
    'connection',
    'content-length',
    'content-type',
    'date',
  ]);
  expect(JSON.parse(cms.body)).toEqual(TASKS_OPEN);
  expect(await wire('GET', '/api/workspace/index/tasks')).toEqual({
    status: cms.status,
    type: cms.type,
    body: cms.body,
  });
  const all = JSON.parse(
    (await wire('GET', '/api/cms/index/tasks?done=1')).body
  );
  expect(all.tasks.map((task: { text: string }) => task.text)).toEqual([
    '寄信',
    '開會',
  ]);
  // Only `done=1` includes finished tasks.
  expect((await wire('GET', '/api/cms/index/tasks?done=true')).body).toBe(
    cms.body
  );
  expect((await wire('GET', '/api/cms/index/tasks?workspace=blog')).body).toBe(
    cms.body
  );
  // An empty workspace parameter means every workspace, not a lookup.
  expect((await wire('GET', '/api/cms/index/tasks?workspace=')).body).toBe(
    cms.body
  );
});

test('GET index/tasks rejects an unknown workspace with the shared error format', async () => {
  const { call } = await setup();
  const missing = await call('GET', '/api/cms/index/tasks?workspace=nope');
  expect(missing.status).toBe(404);
  expect(missing.type).toBe(JSON_TYPE);
  expect(Object.keys(JSON.parse(missing.body))).toEqual(['error']);
  expect(typeof JSON.parse(missing.body).error).toBe('string');
});

test('GET index/page returns the page facts or a 404 without an error code', async () => {
  const { wire } = await setup();
  const facts = await wire('GET', '/api/cms/index/page?id=plan');
  expect(facts.status).toBe(200);
  expect(facts.type).toBe(JSON_TYPE);
  const parsed = JSON.parse(facts.body);
  expect(Object.keys(parsed).sort()).toEqual([
    'dates',
    'headings',
    'links',
    'parsed',
    'tasks',
  ]);
  expect(parsed.headings).toEqual([{ depth: 2, text: '本週', slug: '本週' }]);
  expect(parsed.tasks).toHaveLength(2);
  expect(await wire('GET', '/api/workspace/index/page?id=plan')).toEqual(facts);
  const missing = {
    status: 404,
    type: JSON_TYPE,
    body: '{"error":"Document not found"}',
  };
  expect(await wire('GET', '/api/cms/index/page?id=missing')).toEqual(missing);
  expect(await wire('GET', '/api/cms/index/page')).toEqual(missing);
  expect(await wire('GET', '/api/cms/index/page?id=')).toEqual(missing);
});

test('POST index/task toggles the task line and returns the saved post', async () => {
  const { pages, wire } = await setup();
  const toggled = await wire(
    'POST',
    '/api/cms/index/task',
    JSON.stringify({ path: 'plan.mdx', line: 3, checked: true, text: '寄信' })
  );
  expect(toggled.status).toBe(200);
  expect(toggled.type).toBe(JSON_TYPE);
  const { post, ...rest } = JSON.parse(toggled.body);
  expect(rest).toEqual({});
  expect(post).toMatchObject({
    id: 'plan',
    path: 'plan.mdx',
    previewUrl: '/preview?page=plan',
    retitledLinks: 0,
    markdown: '## 本週\n\n- [x] 寄信 <Date value="2026-11-09" />\n- [x] 開會\n',
  });
  expect(await readFile(path.join(pages, 'plan.mdx'), 'utf8')).toContain(
    '- [x] 寄信 <Date value="2026-11-09" />'
  );
  // The alias prefix reaches the same route; unchecking uses the new revision.
  const undone = await wire(
    'POST',
    '/api/workspace/index/task',
    JSON.stringify({
      path: 'plan.mdx',
      revision: post.revision,
      line: 3,
      checked: 'yes',
    })
  );
  expect(undone.status).toBe(200);
  // Only a literal `true` checks the box.
  expect(JSON.parse(undone.body).post.markdown).toContain('- [ ] 寄信');
});

test('POST index/task reports conflicts and bad input in the shared error format', async () => {
  const { pages, wire } = await setup();
  const post = (payload: unknown) =>
    wire(
      'POST',
      '/api/cms/index/task',
      typeof payload === 'string' ? payload : JSON.stringify(payload)
    );
  expect(
    await post({ path: 'plan.mdx', revision: 'stale', line: 3, checked: true })
  ).toEqual({
    status: 409,
    type: JSON_TYPE,
    body: JSON.stringify({ error: '頁面已變更，請重新整理' }),
  });
  expect(await post({ path: 'plan.mdx', line: 1, checked: true })).toEqual({
    status: 409,
    type: JSON_TYPE,
    body: JSON.stringify({ error: '這一行已不是待辦，請重新整理' }),
  });
  expect(
    await post({ path: 'plan.mdx', line: 3, checked: true, text: '別的事' })
  ).toEqual({
    status: 409,
    type: JSON_TYPE,
    body: JSON.stringify({ error: '待辦內容已變更，請重新整理' }),
  });
  const gone = await post({ path: 'gone.mdx', line: 3, checked: true });
  expect(gone.status).toBe(404);
  expect(gone.type).toBe(JSON_TYPE);
  expect(Object.keys(JSON.parse(gone.body))).toContain('error');
  // A body that is not JSON surfaces as a 500 carrying the parser message.
  const broken = await post('{not json');
  expect(broken.status).toBe(500);
  expect(broken.type).toBe(JSON_TYPE);
  expect(Object.keys(JSON.parse(broken.body))).toEqual(['error']);
  const empty = await post('');
  expect(empty.status).toBe(500);
  expect(JSON.parse(empty.body).error).toBe('Unexpected end of JSON input');
  // None of the rejected requests wrote to the page.
  expect(await readFile(path.join(pages, 'plan.mdx'), 'utf8')).toBe(PLAN);
});

test('POST index/task refuses cross-origin writes before reading the body', async () => {
  const { pages, host, wire } = await setup();
  const body = JSON.stringify({ path: 'plan.mdx', line: 3, checked: true });
  expect(
    await wire('POST', '/api/cms/index/task', body, {
      Origin: 'http://evil.example',
    })
  ).toEqual({
    status: 403,
    type: JSON_TYPE,
    body: '{"error":"Cross-origin writes are not allowed"}',
  });
  expect(
    await wire('POST', '/api/workspace/index/task', body, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 403 });
  expect(await readFile(path.join(pages, 'plan.mdx'), 'utf8')).toBe(PLAN);
  // The same origin, over either scheme, is allowed.
  expect(
    await wire('POST', '/api/cms/index/task', body, {
      Origin: `http://${host}`,
    })
  ).toMatchObject({ status: 200 });
  expect(
    await wire(
      'POST',
      '/api/cms/index/task',
      JSON.stringify({ path: 'plan.mdx', line: 3, checked: false }),
      { Origin: `https://${host}` }
    )
  ).toMatchObject({ status: 200 });
  // Reads are not subject to the origin check.
  expect(
    await wire('GET', '/api/cms/index/tasks', undefined, {
      Origin: 'http://evil.example',
    })
  ).toMatchObject({ status: 200 });
});

test('index paths with another method or shape fall through to the API 404', async () => {
  const { pages, wire } = await setup();
  const body = JSON.stringify({ path: 'plan.mdx', line: 3, checked: true });
  for (const [method, route, payload] of [
    ['POST', '/api/cms/index/tasks', '{}'],
    ['PUT', '/api/cms/index/tasks', '{}'],
    ['DELETE', '/api/cms/index/tasks', undefined],
    ['GET', '/api/cms/index/task', undefined],
    ['PUT', '/api/cms/index/task', body],
    ['PATCH', '/api/cms/index/task', body],
    ['DELETE', '/api/cms/index/task', undefined],
    ['POST', '/api/cms/index/page?id=plan', '{}'],
    ['DELETE', '/api/cms/index/page?id=plan', undefined],
    ['GET', '/api/cms/index', undefined],
    ['GET', '/api/cms/index/', undefined],
    ['GET', '/api/cms/index/nope', undefined],
    ['GET', '/api/cms/index/tasks/', undefined],
    ['GET', '/api/cms/index/tasks/extra', undefined],
    ['GET', '/api/cms/index/page/plan', undefined],
    ['GET', '/api/cms/Index/tasks', undefined],
    ['GET', '/api/workspace/index/nope', undefined],
    ['POST', '/api/workspace/index/tasks', '{}'],
  ] as const)
    expect(await wire(method, route, payload), `${method} ${route}`).toEqual(
      NOT_FOUND
    );
  // HEAD is not GET: it gets the 404 status and headers without a body.
  expect(await wire('HEAD', '/api/cms/index/tasks')).toEqual({
    ...NOT_FOUND,
    body: '',
  });
  expect(await readFile(path.join(pages, 'plan.mdx'), 'utf8')).toBe(PLAN);
});

test('paths outside the API prefixes are handed to the next handler', async () => {
  const { wire } = await setup();
  for (const route of [
    '/index/tasks',
    '/api/index/tasks',
    '/api/cms',
    '/api/workspace',
    '/api/cmsx/index/tasks',
    '/nope',
  ])
    expect(await wire('GET', route), route).toEqual(PASSED_ON);
});
