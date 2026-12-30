import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';
import { notesShellManifest } from './notes-pwa.mjs';

const worker = await readFile(
  new URL('../notes/service-worker.js', import.meta.url),
  'utf8'
);

test('the retiring worker deletes only the PWA caches, unregisters and reloads its windows', async () => {
  const listeners = new Map<string, (event: unknown) => void>();
  const stores = new Set([
    'notes-shell-v1-abc',
    'notes-photos-v1',
    'someone-else',
  ]);
  const navigate = vi.fn(async () => {});
  const unregister = vi.fn(async () => true);
  const skipWaiting = vi.fn();
  runInNewContext(worker, {
    self: {
      addEventListener: (name: string, listener: (event: unknown) => void) =>
        listeners.set(name, listener),
      skipWaiting,
      registration: { unregister },
      clients: {
        matchAll: async () => [{ url: 'https://x/notes', navigate }],
      },
    },
    caches: {
      keys: async () => [...stores],
      delete: async (name: string) => stores.delete(name),
    },
  });
  listeners.get('install')?.({});
  expect(skipWaiting).toHaveBeenCalledOnce();
  let done: Promise<unknown> = Promise.resolve();
  listeners.get('activate')?.({
    waitUntil: (value: Promise<unknown>) => {
      done = value;
    },
  });
  await done;
  expect([...stores]).toEqual(['someone-else']);
  expect(unregister).toHaveBeenCalledOnce();
  expect(navigate).toHaveBeenCalledWith('https://x/notes');
});

test('build manifest contains only generated static UI and changes with worker and assets', () => {
  const bundle = {
    'assets/app-123.js': {
      type: 'chunk',
      isEntry: true,
      name: 'app',
      fileName: 'assets/app-123.js',
      code: 'app',
    },
    'assets/lazy-123.js': { type: 'chunk', code: 'lazy' },
    'notes/index.html': { type: 'asset', source: 'generic html' },
    'api/private.json': { type: 'asset', source: 'never cache' },
  };
  const files = { 'notes-offline.html': 'offline' };
  const result = notesShellManifest(bundle, files, worker);
  expect(result.assets).toEqual([
    '/assets/app-123.js',
    '/assets/lazy-123.js',
    '/notes-offline.html',
  ]);
  expect(result.precache).toEqual(result.assets);
  expect(
    notesShellManifest(bundle, files, `${worker}\n// updated`).version
  ).not.toBe(result.version);
  expect(
    notesShellManifest(
      { ...bundle, 'assets/lazy-123.js': { type: 'chunk', code: 'changed' } },
      files,
      worker
    ).version
  ).not.toBe(result.version);
});
