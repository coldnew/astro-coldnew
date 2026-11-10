import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
  classifyChange,
  createWorkspaceWatcher,
} from './workspace-watcher.mjs';

const cleanups: (() => unknown)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

test('only pages, chats and the workspace list matter', () => {
  expect(classifyChange('pages/personal/筆記.mdx')).toEqual({
    type: 'page',
    path: 'personal/筆記.mdx',
  });
  expect(classifyChange('pages/legacy.md')).toMatchObject({ type: 'page' });
  expect(classifyChange('workspaces.json')).toEqual({ type: 'workspaces' });
  expect(
    classifyChange('chats/00000000-0000-4000-8000-000000000000.mdx')
  ).toEqual({ type: 'chat', id: '00000000-0000-4000-8000-000000000000' });
  for (const ignored of [
    'pages/.paths.json',
    'pages/personal/.筆記.mdx.123.tmp',
    'pages/personal/image.png',
    'chats/.deleted/00000000-0000-4000-8000-000000000000.mdx',
    'chats/x.mdx',
    'history/abc/1.mdx',
    'finance/ledger.json',
    'server-settings.json',
  ])
    expect(classifyChange(ignored)).toBeNull();
});

test('batches changes with revisions and runs only while subscribed', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'watcher-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'pages', 'personal'), { recursive: true });
  const callbacks: ((event: string, name: string) => void)[] = [];
  let closed = 0;
  const watcher = createWorkspaceWatcher(root, {
    delay: 10,
    watchImpl: ((_root: string, _options: object, callback: never) => {
      callbacks.push(callback);
      return { close: () => closed++ };
    }) as never,
  });
  const batches: unknown[][] = [];
  const off = watcher.subscribe((batch) => batches.push(batch));
  expect(callbacks).toHaveLength(1);

  await writeFile(path.join(root, 'pages', 'personal', 'a.mdx'), 'A');
  const notify = (name: string) => callbacks[0]('change', name);
  notify(path.join('pages', 'personal', 'a.mdx'));
  notify(path.join('pages', 'personal', 'a.mdx'));
  notify(path.join('pages', 'personal', 'gone.mdx'));
  notify(path.join('pages', '.paths.json'));
  notify('workspaces.json');
  await new Promise((resolve) => setTimeout(resolve, 40));
  expect(batches).toHaveLength(1);
  expect(batches[0]).toEqual([
    {
      type: 'page',
      path: 'personal/a.mdx',
      revision:
        '559aead08264d5795d3909718cdd05abd49572e84fe55590eef31a88a08fdffd',
    },
    { type: 'page', path: 'personal/gone.mdx', revision: null },
    { type: 'workspaces' },
  ]);
  off();
  expect(closed).toBe(1);
});

test('reports real file system edits', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'watcher-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'pages'), { recursive: true });
  const watcher = createWorkspaceWatcher(root, { delay: 20 });
  cleanups.push(() => watcher.close());
  const seen: { path?: string; revision?: string | null }[] = [];
  watcher.subscribe((batch) => seen.push(...batch));
  await new Promise((resolve) => setTimeout(resolve, 50));
  // Atomic save as the content store does it: temp file, then rename.
  await writeFile(path.join(root, 'pages', '.x.mdx.1.tmp'), 'hello');
  await rename(
    path.join(root, 'pages', '.x.mdx.1.tmp'),
    path.join(root, 'pages', 'x.mdx')
  );
  for (let i = 0; i < 100 && !seen.some((c) => c.path === 'x.mdx'); i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  expect(seen.find((c) => c.path === 'x.mdx')?.revision).toMatch(
    /^[a-f0-9]{64}$/
  );
  expect(seen.every((c) => !String(c.path).includes('.tmp'))).toBe(true);
});

test('a stopped watcher cannot deliver an in-flight read into a new subscription', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'watcher-generation-'));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  await mkdir(path.join(root, 'pages'));
  const file = path.join(root, 'pages/note.mdx');
  await writeFile(file, 'A');
  const callbacks: ((event: string, name: string) => void)[] = [];
  let release = () => {};
  const paused = new Promise<void>((resolve) => {
    release = resolve;
  });
  let reads = 0;
  const watcher = createWorkspaceWatcher(root, {
    delay: 10,
    readBatch: async (operation) => {
      if (++reads === 1) await paused;
      return operation();
    },
    watchImpl: ((_root: string, _options: object, callback: never) => {
      callbacks.push(callback);
      return { close() {} };
    }) as never,
  });
  cleanups.push(() => watcher.close());
  const old: unknown[][] = [],
    current: { path?: string; revision?: string }[][] = [];
  const off = watcher.subscribe((batch) => old.push(batch));
  callbacks[0]('change', 'pages/note.mdx');
  await expect.poll(() => reads).toBe(1);
  off();
  watcher.subscribe((batch) => current.push(batch));
  await writeFile(file, 'B');
  callbacks[1]('change', 'pages/note.mdx');
  callbacks[0]('change', 'pages/ghost.mdx');
  release();
  await expect.poll(() => current.length).toBe(1);
  expect(old).toEqual([]);
  expect(current[0]).toHaveLength(1);
  expect(current[0][0].path).toBe('note.mdx');
});
