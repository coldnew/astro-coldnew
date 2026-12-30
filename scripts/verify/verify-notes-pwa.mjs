import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

// The PWA is retired (the iPhone uses the native App). A browser that still
// has the old worker must end up with no worker and no Cache Storage copies,
// keep its IndexedDB drafts, and never register a worker again.
const booted = (page) =>
  page.waitForFunction(() => !document.querySelector('#cms-root.cms-boot'));
const fixture = await createNotesHarness({ prefix: 'notes-pwa-retired-' });
try {
  for (const engine of [chromium, firefox, webkit].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox,webkit')
      .split(',')
      .includes(engine.name())
  )) {
    const browser = await fixture.launch(engine);
    const context = await browser.newContext();
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', appErrors(errors, fixture.origin));
    await page.goto(`${fixture.origin}/notes`);
    await booted(page);
    assert.equal(
      await page.evaluate(
        async () => (await navigator.serviceWorker.getRegistrations()).length
      ),
      0,
      `${engine.name()}: the app registers no worker`
    );
    // What an old install left behind: its caches, a draft, and the worker.
    await page.evaluate(async () => {
      await (await caches.open('notes-shell-v1-old')).put(
        '/notes',
        new Response('old shell')
      );
      await (await caches.open('notes-photos-v1')).put(
        '/photo',
        new Response('photo')
      );
      await (await caches.open('someone-else')).put('/x', new Response('x'));
      await new Promise((resolve, reject) => {
        const open = indexedDB.open('pwa-retire-check', 1);
        open.onupgradeneeded = () => open.result.createObjectStore('drafts');
        open.onsuccess = () => {
          const tx = open.result.transaction('drafts', 'readwrite');
          tx.objectStore('drafts').put('keep me', 'draft');
          tx.oncomplete = () => {
            open.result.close();
            resolve();
          };
          tx.onerror = () => reject(tx.error);
        };
        open.onerror = () => reject(open.error);
      });
      await navigator.serviceWorker.register('/notes-sw.js', { scope: '/' });
    });
    const state = () =>
      page.evaluate(async () => ({
        workers: (await navigator.serviceWorker.getRegistrations()).length,
        caches: (await caches.keys()).sort(),
      }));
    const after = await until(
      state,
      (value) =>
        value.workers === 0 && !value.caches.includes('notes-photos-v1'),
      { timeoutMs: 30000, label: `${engine.name()}: worker retired` }
    );
    assert.deepEqual(after.caches, ['someone-else']);
    await booted(page);
    assert.equal(
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const open = indexedDB.open('pwa-retire-check', 1);
            open.onsuccess = () => {
              const get = open.result
                .transaction('drafts')
                .objectStore('drafts')
                .get('draft');
              get.onsuccess = () => {
                open.result.close();
                resolve(get.result);
              };
              get.onerror = () => reject(get.error);
            };
            open.onerror = () => reject(open.error);
          })
      ),
      'keep me',
      `${engine.name()}: drafts survive`
    );
    await page.reload();
    await booted(page);
    assert.equal((await state()).workers, 0, `${engine.name()}: stays retired`);
    assert.deepEqual(errors, [], `${engine.name()}: browser errors`);
    await browser.close();
  }
  console.log('PWA retirement verified');
} finally {
  await fixture.close();
}
