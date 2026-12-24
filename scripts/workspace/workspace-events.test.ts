import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { createWorkspaceApi } from './workspace-api.mjs';

const cleanups: (() => Promise<unknown> | undefined)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

test('external edits and saves arrive on the event stream with revisions', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'events-'));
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
  cleanups.push(() => api.close());
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing port');
  const base = `http://127.0.0.1:${address.port}/api/workspace`;

  const controller = new AbortController();
  cleanups.push(() => controller.abort());
  const response = await fetch(`${base}/events`, { signal: controller.signal });
  expect(response.headers.get('content-type')).toContain('text/event-stream');
  const reader = (response.body as ReadableStream<Uint8Array>).getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let connected = false;
  let pending: Promise<ReadableStreamReadResult<Uint8Array>> | undefined;
  const changes: { type: string; path?: string; revision?: string | null }[] =
    [];
  const until = async (check: () => boolean) => {
    const deadline = Date.now() + 4000;
    while (!check()) {
      if (Date.now() > deadline) throw new Error(`timeout: ${buffer}`);
      // Keep one read in flight so a timeout never drops a chunk.
      pending ??= reader.read();
      const result = await Promise.race([
        pending,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 200)),
      ]);
      if (!result) continue;
      pending = undefined;
      const { value } = result;
      if (!value) continue;
      buffer += decoder.decode(value, { stream: true });
      if (buffer.includes('retry:')) connected = true;
      for (const block of buffer.split('\n\n').slice(0, -1)) {
        const data = /^data: (.*)$/m.exec(block)?.[1];
        if (block.startsWith('event: change') && data)
          changes.push(...JSON.parse(data));
      }
      buffer = buffer.slice(buffer.lastIndexOf('\n\n') + 2);
    }
  };
  await until(() => connected);
  await new Promise((resolve) => setTimeout(resolve, 100));

  // An edit made outside the app, e.g. by git pull.
  await writeFile(path.join(pages, 'outside.mdx'), '---\ntitle: X\n---\nHi\n');
  await until(() => changes.some((c) => c.path === 'outside.mdx'));

  // A save through the API reports the same revision the API returned.
  const saved = await (
    await fetch(`${base}/page`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        frontmatter: { title: 'Saved', workspaceId: 'personal' },
        markdown: 'Body\n',
      }),
    })
  ).json();
  await until(() =>
    changes.some(
      (c) => c.path === saved.post.path && c.revision === saved.post.revision
    )
  );
  expect(changes.some((c) => String(c.path).includes('.tmp'))).toBe(false);
});
