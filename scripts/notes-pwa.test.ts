import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
import { expect, test, vi } from 'vitest';
import { notesShellManifest } from './notes-pwa.mjs';

const worker = await readFile(
  new URL('../notes/service-worker.js', import.meta.url),
  'utf8'
);
const manifest = {
  version: 'test',
  assets: ['/assets/app-123.js', '/notes-offline.html'],
  precache: ['/notes-offline.html'],
};
// Real caches keep a response's URL; Response.clone() alone drops it.
const copy = (response: Response) => {
  const clone = response.clone();
  Object.defineProperty(clone, 'url', { value: response.url });
  return clone;
};
async function setup(shell = manifest) {
  type WorkerRequest = {
    url: string;
    method: string;
    mode: string;
    headers: Headers;
  };
  type WorkerEvent =
    | { waitUntil: (value: Promise<unknown>) => void }
    | {
        request: WorkerRequest;
        respondWith: (value: Promise<Response>) => void;
      };
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const stores = new Map<string, Map<string, Response>>();
  const cacheStorage = {
    async open(name: string) {
      const values = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, values);
      return {
        async put(key: string, value: Response) {
          values.set(key, copy(value));
        },
        async match(key: string) {
          const value = values.get(key);
          return value && copy(value);
        },
      };
    },
    async keys() {
      return [...stores.keys()];
    },
    async delete(name: string) {
      return stores.delete(name);
    },
  };
  const fetch = vi.fn(async (request: Request | WorkerRequest | string) => {
    const url = typeof request === 'string' ? request : request.url;
    const response = new Response(
      url.endsWith('.html') ? '<h1>無法連線到筆記伺服器</h1>' : 'static UI',
      {
        headers: {
          'Content-Type': url.endsWith('.html')
            ? 'text/html'
            : 'text/javascript',
        },
      }
    );
    Object.defineProperty(response, 'url', { value: url });
    return response;
  });
  const skipWaiting = vi.fn(),
    claim = vi.fn();
  runInNewContext(worker, {
    self: {
      NOTES_SHELL: shell,
      location: { origin: 'https://notes.test' },
      addEventListener: (kind: string, handler: (event: WorkerEvent) => void) =>
        listeners.set(kind, handler),
      skipWaiting,
      clients: { claim },
    },
    caches: cacheStorage,
    fetch,
    Request,
    Response,
    URL,
    Set,
  });
  const lifecycle = async (kind: string) => {
    let promise: Promise<unknown> | undefined;
    listeners.get(kind)?.({
      waitUntil: (value) => {
        promise = value;
      },
    });
    await promise;
  };
  const request = (
    path: string,
    method = 'GET',
    mode = 'cors',
    headers = {}
  ) => {
    let response: Promise<Response> | undefined;
    listeners.get('fetch')?.({
      request: {
        url: new URL(path, 'https://notes.test').href,
        method,
        mode,
        headers: new Headers(headers),
      },
      respondWith: (value) => {
        response = value;
      },
    });
    return response as Promise<Response> | undefined;
  };
  return {
    stores,
    cacheStorage,
    fetch,
    lifecycle,
    request,
    skipWaiting,
    claim,
  };
}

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
test('never intercepts APIs, streams, notes, attachments, previews, writes or unknown URLs', async () => {
  const f = await setup();
  for (const url of [
    '/api/workspace/pages',
    '/api/workspace/page?id=private',
    '/api/workspace/events',
    '/api/workspace/assets/a.png',
    '/preview/private',
    '/assets/not-in-build.js',
    '/assets/app-123.js?key=private',
    'https://third.test/assets/app-123.js',
  ])
    expect(f.request(url)).toBeUndefined();
  expect(f.request('/assets/app-123.js', 'POST')).toBeUndefined();
  expect(
    f.request('/assets/app-123.js', 'GET', 'cors', { Range: 'bytes=0-10' })
  ).toBeUndefined();
  expect(f.fetch).not.toHaveBeenCalled();
  expect(f.stores.size).toBe(0);
});
test('offline navigation serves a static notice without caching navigation URLs or touching drafts', async () => {
  const f = await setup();
  await f.lifecycle('install');
  f.fetch.mockRejectedValue(new Error('Offline'));
  const response = await f.request('/app?path=PRIVATE_NOTE', 'GET', 'navigate');
  expect(response?.status).toBe(503);
  expect(await response?.text()).toContain('無法連線到筆記伺服器');
  expect([...(f.stores.get('notes-shell-v1-test')?.keys() ?? [])]).toEqual([
    '/notes-offline.html',
  ]);
  expect(f.skipWaiting).not.toHaveBeenCalled();
  expect(f.claim).not.toHaveBeenCalled();
});
test('only successful immutable UI is cached; cache failures do not break the network response', async () => {
  const f = await setup();
  await f.request('/assets/app-123.js');
  await f.request('/assets/app-123.js');
  expect(f.fetch).toHaveBeenCalledTimes(1);
  f.cacheStorage.open = async () => {
    throw new Error('Storage denied');
  };
  expect(await (await f.request('/assets/app-123.js'))?.text()).toBe(
    'static UI'
  );
  f.fetch.mockRejectedValue(new Error('Offline'));
  expect((await f.request('/app', 'GET', 'navigate'))?.status).toBe(503);
});
test('failed installs retain the previous version; activation removes only our retired caches', async () => {
  const f = await setup();
  f.stores.set('notes-shell-v1-old', new Map());
  f.stores.set('unrelated-app', new Map());
  f.fetch.mockResolvedValue(
    new Response('private response', {
      headers: { 'Content-Type': 'application/json' },
    })
  );
  await expect(f.lifecycle('install')).rejects.toThrow(
    'Invalid notes shell asset'
  );
  expect([...f.stores.keys()]).toEqual(['notes-shell-v1-old', 'unrelated-app']);
  f.stores.set('notes-shell-v1-test', new Map());
  await f.lifecycle('activate');
  expect([...f.stores.keys()]).toEqual([
    'unrelated-app',
    'notes-shell-v1-test',
  ]);
  expect(f.skipWaiting).not.toHaveBeenCalled();
  expect(f.claim).not.toHaveBeenCalled();
});
test('updates reuse hashed assets from an earlier shell and reload the rest', async () => {
  const f = await setup({
    version: 'test',
    assets: ['/assets/app-123.js', '/assets/new-456.js', '/notes-offline.html'],
    precache: [
      '/assets/app-123.js',
      '/assets/new-456.js',
      '/notes-offline.html',
    ],
  });
  const kept = (url: string, body: string, type: string) => {
    const response = new Response(body, { headers: { 'Content-Type': type } });
    Object.defineProperty(response, 'url', {
      value: `https://notes.test${url}`,
    });
    return response;
  };
  f.stores.set(
    'notes-shell-v1-old',
    new Map([
      [
        '/assets/app-123.js',
        kept('/assets/app-123.js', 'old UI', 'text/javascript'),
      ],
      ['/notes-offline.html', kept('/notes-offline.html', 'old', 'text/html')],
    ])
  );
  f.stores.set(
    'unrelated-app',
    new Map([
      [
        '/assets/new-456.js',
        kept('/assets/new-456.js', 'x', 'text/javascript'),
      ],
    ])
  );
  await f.lifecycle('install');
  expect(
    f.fetch.mock.calls.map(([request]) => (request as Request).url).sort()
  ).toEqual([
    'https://notes.test/assets/new-456.js',
    'https://notes.test/notes',
    'https://notes.test/notes-offline.html',
  ]);
  const cache = await f.cacheStorage.open('notes-shell-v1-test');
  expect(await (await cache.match('/assets/app-123.js'))?.text()).toBe(
    'old UI'
  );
  expect(await (await cache.match('/notes-offline.html'))?.text()).not.toBe(
    'old'
  );
});
test('the app page is cached at install and opens from the device without the network', async () => {
  const f = await setup();
  const network = f.fetch.getMockImplementation();
  f.fetch.mockImplementation(async (request) => {
    const url = typeof request === 'string' ? request : request.url;
    if (!url.endsWith('/notes')) return network?.(request) as Promise<Response>;
    const page = new Response('<div id="cms-root"></div>', {
      headers: { 'Content-Type': 'text/html; charset=utf-8' },
    });
    Object.defineProperty(page, 'url', { value: url });
    return page;
  });
  await f.lifecycle('install');
  f.fetch.mockRejectedValue(new Error('Offline'));
  const response = await f.request('/app?path=PRIVATE_NOTE', 'GET', 'navigate');
  expect(await response?.text()).toBe('<div id="cms-root"></div>');
  // Stored under a fixed key, never under the navigation URL with its query.
  expect(
    [...(f.stores.get('notes-shell-v1-test')?.keys() ?? [])].sort()
  ).toEqual(['/__notes-app-shell', '/notes-offline.html']);
});
