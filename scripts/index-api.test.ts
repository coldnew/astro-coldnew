import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace/workspace-api.mjs';

const cleanups: (() => Promise<unknown>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

test('index routes report tasks across pages and per-page facts', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'index-api-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const api = createWorkspaceApi({
    root: pages,
    publicationsRoot: path.join(root, 'publications'),
  });
  const server = createServer((req, res) => {
    void api.handle(req, res, () => {
      res.statusCode = 404;
      res.end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  cleanups.push(
    () => new Promise<void>((resolve) => server.close(() => resolve()))
  );
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const get = async (route: string) => {
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/workspace/${route}`
    );
    return { status: response.status, data: await response.json() };
  };
  await writeFile(
    path.join(pages, 'plan.mdx'),
    '---\nid: plan\ntitle: Plan\n---\n## 本週\n\n- [ ] 寄信 <Date value="2026-11-09" />\n- [x] 開會\n'
  );
  const open = await get('index/tasks');
  expect(open.data.tasks).toEqual([
    expect.objectContaining({
      text: '寄信',
      due: '2026-11-09',
      pageId: 'plan',
      title: 'Plan',
      line: 3,
    }),
  ]);
  expect((await get('index/tasks?done=1')).data.tasks).toHaveLength(2);
  expect((await get('index/tasks?workspace=nope')).status).toBe(404);
  const facts = await get('index/page?id=plan');
  expect(facts.data.headings).toEqual([
    { depth: 2, text: '本週', slug: '本週' },
  ]);
  // Disk edits show up without restarting: the index follows revisions.
  await writeFile(
    path.join(pages, 'plan.mdx'),
    '---\nid: plan\ntitle: Plan\n---\n- [x] 寄信\n'
  );
  expect((await get('index/tasks')).data.tasks).toEqual([]);
  expect((await get('index/page?id=missing')).status).toBe(404);
});
