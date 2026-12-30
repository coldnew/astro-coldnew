// The notes PWA is retired: the iPhone uses the native App (ios/), which has
// the UI built in. This last worker replaces an installed one, deletes the
// app and photo copies it kept in Cache Storage, unregisters itself and
// reloads its windows onto the server. Drafts and offline photos live in
// IndexedDB and are left alone.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys())
        if (key.startsWith('notes-shell-') || key.startsWith('notes-photos-'))
          await caches.delete(key);
      await self.registration.unregister();
      for (const client of await self.clients.matchAll({ type: 'window' }))
        client.navigate(client.url).catch(() => {});
    })()
  );
});
