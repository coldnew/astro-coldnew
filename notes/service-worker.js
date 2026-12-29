/* NOTES_SHELL is injected by the notes build, never from workspace content. */
const { version, assets, precache } = self.NOTES_SHELL;
const cacheName = `notes-shell-v1-${version}`;
// Not a URL the server serves, so no navigation response is cached under its own URL.
const APP_SHELL = '/__notes-app-shell';
const allowed = new Set(assets);
const absolute = (url) => new URL(url, self.location.origin).href;
const validResponse = (response, url) => {
  if (!response.ok || response.redirected || response.url !== absolute(url))
    return false;
  const type = response.headers.get('Content-Type') ?? '';
  if (url.endsWith('.js'))
    return /^(?:text|application)\/javascript/i.test(type);
  if (url.endsWith('.css')) return /^text\/css/i.test(type);
  if (url.endsWith('.html')) return /^text\/html/i.test(type);
  if (url.endsWith('.webmanifest'))
    return /^application\/manifest\+json/i.test(type);
  if (url.endsWith('.wasm')) return /^application\/wasm/i.test(type);
  if (/\.(?:woff2?|ttf|otf)$/.test(url)) return /^font\//i.test(type);
  return /\.(?:png|svg)$/.test(url) && /^image\//i.test(type);
};

// Build assets are named by a hash of their contents, so a file an earlier
// shell already validated is byte-identical; an update then downloads only
// what changed instead of the whole shell. Unhashed public files always reload.
const reusable = async (url) => {
  if (!url.startsWith('/assets/')) return undefined;
  for (const key of await caches.keys()) {
    if (!key.startsWith('notes-shell-v1-') || key === cacheName) continue;
    const hit = await (await caches.open(key)).match(url);
    if (hit && validResponse(hit, url)) return hit;
  }
  return undefined;
};

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(cacheName);
        await Promise.all(
          precache.map(async (url) => {
            if (!allowed.has(url))
              throw new Error('Invalid notes shell whitelist');
            const kept = await reusable(url).catch(() => undefined);
            if (kept) {
              await cache.put(url, kept);
              return;
            }
            const response = await fetch(
              new Request(absolute(url), { cache: 'reload' })
            );
            if (!validResponse(response, url))
              throw new Error(`Invalid notes shell asset: ${url}`);
            await cache.put(url, response);
          })
        );
      } catch (error) {
        await caches.delete(cacheName);
        throw error;
      }
      // The app page itself, so it opens from the phone like a native app.
      // It belongs to this build's cache, so it always matches these assets.
      try {
        const page = await fetch(
          // /notes, not /app: the bare /app page names the launcher's icon.
          new Request(absolute('/notes'), { cache: 'reload' })
        );
        if (
          page.ok &&
          /^text\/html/i.test(page.headers.get('Content-Type') ?? '')
        )
          await (await caches.open(cacheName)).put(APP_SHELL, page);
      } catch {
        /* Without it, navigation stays network-first with the offline screen. */
      }
      // No skipWaiting: an update must not replace a running editor.
    })()
  );
});
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('notes-shell-v1-') && key !== cacheName)
          await caches.delete(key);
      // No clients.claim: existing tabs retain their current document and editor.
    })()
  );
});
self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (
    request.mode === 'navigate' &&
    ['/app', '/', '/notes', '/note', '/finance', '/diary', '/journal'].includes(
      url.pathname
    )
  ) {
    event.respondWith(
      (async () => {
        // Local-first: open instantly from this device; the app loads its
        // data from the server, or from the on-device copy when unreachable.
        const shell = await caches
          .open(cacheName)
          .then((cache) => cache.match(APP_SHELL))
          .catch(() => undefined);
        // 帳本, 日記 and the bare /app launcher are the same shell under their
        // own home-screen name and manifest (the server rewrites it the same
        // way in scripts/api/asset-routes.mjs).
        const [id, name] =
          url.pathname === '/finance'
            ? ['finance', '帳本']
            : ['/diary', '/journal'].includes(url.pathname)
              ? ['diary', '日記']
              : ['/app', '/'].includes(url.pathname) && !url.search
                ? ['app', 'App']
                : [];
        if (shell && id)
          return new Response(
            (await shell.text())
              .replace('/manifest.webmanifest', `/${id}.webmanifest`)
              .replace('<title>筆記工作區</title>', `<title>${name}</title>`)
              .replace(
                'rel="icon" href="/icon.svg"',
                `rel="icon" href="/${id}-icon.svg"`
              )
              .replace(
                'rel="apple-touch-icon" href="/apple-touch-icon.png"',
                `rel="apple-touch-icon" href="/${id}-apple-touch-icon.png"`
              )
              .replace(
                'name="apple-mobile-web-app-title" content="筆記"',
                `name="apple-mobile-web-app-title" content="${name}"`
              ),
            { headers: shell.headers }
          );
        if (shell) return shell;
        try {
          // A sleeping Mac or dropped VPN leaves the connection hanging rather
          // than failing; fall back to the offline screen after a few seconds.
          const response = await fetch(request, {
            signal: AbortSignal.timeout(5000),
          });
          if (response.status < 500) return response;
        } catch {
          /* The offline screen contains no note data or draft actions. */
        }
        const offline = await caches
          .open(cacheName)
          .then((cache) => cache.match('/notes-offline.html'))
          .catch(() => undefined);
        return new Response(
          offline
            ? await offline.text()
            : '<meta http-equiv="refresh" content="5"><p>無法連線到筆記伺服器，5 秒後重試…</p>',
          {
            status: 503,
            headers: {
              'Content-Type': 'text/html; charset=utf-8',
              'Cache-Control': 'no-store',
            },
          }
        );
      })()
    );
    return;
  }
  // A photo added offline shows from this device until it is uploaded
  // (src/components/cms/offline-photos.ts); everything else goes to the server.
  const path = url.searchParams.get('path') ?? '';
  if (
    url.pathname === '/api/workspace/assets' &&
    path.startsWith('_offline/')
  ) {
    event.respondWith(
      queuedPhoto(`/blog/${path}`).then((photo) => photo ?? fetch(request))
    );
    return;
  }
  // Photos already seen also show offline (日記 photo cards, note images):
  // the copy kept on this device first, refreshed from the server behind it.
  if (
    url.pathname === '/api/workspace/assets' &&
    /\.(?:jpe?g|png|webp|gif|heic|avif)$/i.test(path) &&
    !request.headers.has('Range')
  ) {
    event.respondWith(seenPhoto(request));
    return;
  }
  // Exact build whitelist only. API, SSE, attachments, previews, query strings,
  // range requests and writes are never intercepted, cached or queued.
  if (url.search || !allowed.has(url.pathname) || request.headers.has('Range'))
    return;
  event.respondWith(
    (async () => {
      let cache;
      try {
        cache = await caches.open(cacheName);
        const cached = await cache.match(url.pathname);
        if (cached) return cached;
      } catch {
        /* Storage failure must not prevent an online asset loading. */
      }
      const response = await fetch(request);
      if (validResponse(response, url.pathname)) {
        try {
          await cache?.put(url.pathname, response.clone());
        } catch {
          /* Online response remains usable. */
        }
      }
      return response;
    })()
  );
});

const queuedPhoto = (url) =>
  new Promise((resolve) => {
    const request = indexedDB.open('notes-offline-photos', 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore('photos', { keyPath: 'url' });
    request.onerror = () => resolve(undefined);
    request.onsuccess = () => {
      const db = request.result;
      const done = (response) => {
        db.close();
        resolve(response);
      };
      try {
        const get = db.transaction('photos').objectStore('photos').get(url);
        get.onerror = () => done(undefined);
        get.onsuccess = () =>
          done(
            get.result &&
              new Response(get.result.bytes, {
                headers: {
                  'Content-Type': get.result.type,
                  'Cache-Control': 'no-store',
                },
              })
          );
      } catch {
        done(undefined);
      }
    };
  });

// Read-only capability handshake: old active shells must not promise a reader
// that exists only in a waiting update. Activation happens only when the user
// presses 立即更新 (notes-skip-waiting); no content messages.
self.addEventListener('message', (event) => {
  // shortcut: other open windows keep the old page and lose its cached lazy chunks offline; fine while one phone window is the norm.
  if (event.data === 'notes-skip-waiting') void self.skipWaiting();
  if (event.data === 'notes-offline-reader-capability')
    event.ports?.[0]?.postMessage({ offlineReading: 1 });
});

const PHOTOS = 'notes-photos-v1';
// shortcut: keeps the 200 most recently loaded photos (each under 8 MB), not every
// photo in the workspace; add a 下載全部照片 option if offline 回顧 needs more.
const PHOTO_LIMIT = 200;
// A photo kept on this device shows at once and is refreshed in the background,
// so a slow connection does not hold up pictures already seen.
async function seenPhoto(request) {
  const kept = await caches
    .open(PHOTOS)
    .then((cache) => cache.match(request.url))
    .catch(() => undefined);
  if (kept) {
    void fetchPhoto(request).catch(() => {});
    return kept;
  }
  return fetchPhoto(request);
}
async function fetchPhoto(request) {
  const response = await fetch(request);
  const size = Number(response.headers.get('Content-Length') ?? 0);
  if (
    response.ok &&
    /^image\//i.test(response.headers.get('Content-Type') ?? '') &&
    size < 8 * 1024 * 1024
  ) {
    const copy = response.clone();
    // Not awaited: the picture shows while its copy is stored.
    void (async () => {
      const cache = await caches.open(PHOTOS);
      await cache.delete(request.url);
      await cache.put(request.url, copy);
      const keys = await cache.keys();
      for (const old of keys.slice(0, Math.max(0, keys.length - PHOTO_LIMIT)))
        await cache.delete(old);
    })().catch(() => {});
  }
  return response;
}
