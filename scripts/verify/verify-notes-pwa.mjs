import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { chromium, devices, firefox, webkit } from 'playwright';
import { createNotesHarness, until, waitSaved } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

const draftRecords = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open('notes-drafts', 1);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction('drafts', 'readonly');
          const all = transaction.objectStore('drafts').getAll();
          transaction.oncomplete = () => {
            db.close();
            resolve(all.result);
          };
          transaction.onerror = () => {
            db.close();
            reject(transaction.error);
          };
        };
        request.onerror = () => reject(request.error);
      })
  );
const cacheAudit = (page) =>
  page.evaluate(async () => {
    const names = await caches.keys();
    const entries = [];
    for (const name of names) {
      const cache = await caches.open(name);
      for (const request of await cache.keys()) {
        const response = await cache.match(request);
        const body = await response.text();
        entries.push({
          name,
          url: request.url,
          privateData: /PWA_PRIVATE_(?:BODY|TITLE|DRAFT|QUEUE)/.test(body),
        });
      }
    }
    return { names, entries };
  });
async function ready(page) {
  await page.waitForFunction(
    async () =>
      Boolean(
        navigator.serviceWorker &&
          (await navigator.serviceWorker.getRegistration())?.active?.state ===
            'activated'
      ),
    undefined,
    { timeout: 45000 }
  );
}

const fixture = await createNotesHarness({ prefix: 'notes-pwa-' });
const workerFile = path.join(fixture.assets, 'notes-sw.js');
const offlineFile = path.join(fixture.assets, 'notes-offline.html');
const originalWorker = await readFile(workerFile, 'utf8');
const originalOffline = await readFile(offlineFile, 'utf8');
const shell = JSON.parse(
  await readFile(path.join(fixture.assets, 'notes-shell.json'), 'utf8')
);
try {
  for (const engine of [chromium, firefox, webkit].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox,webkit')
      .split(',')
      .includes(engine.name())
  )) {
    await writeFile(workerFile, originalWorker);
    await writeFile(offlineFile, originalOffline);
    const proxy = await fixture.networkProxy();
    const browser = await fixture.launch(engine);
    const context = await browser.newContext(
      engine === webkit ? devices['iPad Pro 11'] : {}
    );
    let page = await context.newPage();
    page.setDefaultTimeout(30000);
    page.on('dialog', (dialog) => void dialog.accept());
    const errors = [];
    // A reload can cut off a code chunk's download; that is not an app error.
    page.on('pageerror', appErrors(errors, proxy.origin));
    const source = (
      await fixture.api('page', {
        frontmatter: {
          title: `PWA_PRIVATE_TITLE ${engine.name()}`,
          workspaceId: 'personal',
        },
        markdown: 'PWA_PRIVATE_BODY original.\n',
      })
    ).post;
    const url = `${proxy.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`;
    await page.goto(url);
    await waitSaved(page);
    await ready(page);
    await page.evaluate(async () => navigator.serviceWorker.ready);
    await page.goto(url);
    await page
      .waitForFunction(() => Boolean(navigator.serviceWorker.controller))
      .catch(async (error) => {
        console.error(
          'PWA controller diagnostics',
          page.url(),
          await page.evaluate(async () => {
            const registration =
              await navigator.serviceWorker.getRegistration();
            return {
              secure: isSecureContext,
              controller: navigator.serviceWorker.controller?.scriptURL,
              active: registration?.active?.state,
              waiting: registration?.waiting?.state,
              scope: registration?.scope,
              caches: await caches.keys(),
            };
          }),
          errors
        );
        throw error;
      });
    await waitSaved(page);
    const served = await context.request.get(`${proxy.origin}/notes-sw.js`);
    assert.equal(served.headers()['cache-control'], 'no-cache');
    assert.equal(served.headers()['service-worker-allowed'], '/');
    const manifest = await (
      await context.request.get(`${proxy.origin}/manifest.webmanifest`)
    ).json();
    assert.equal(manifest.display, 'standalone');
    await page.evaluate(async () => {
      for (const route of [
        '/api/workspace/pages',
        '/api/workspace/page?id=missing',
        '/api/workspace/events-invalid',
        '/api/cms/ai/config',
      ])
        await fetch(route)
          .then((response) => response.text())
          .catch(() => {});
    });
    const blockSave = (route) => route.abort('internetdisconnected');
    await page.route('**/api/workspace/save', blockSave);
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    await page
      .getByLabel('MDX 原始碼', { exact: true })
      .fill('PWA_PRIVATE_DRAFT must survive offline and updates.\n');
    const all = await until(
      () => draftRecords(page),
      (records) =>
        records.some((draft) => draft.page === source.id && draft.pendingSave),
      { label: 'Durable PWA draft' }
    );
    const own = all.find(
      (draft) => draft.page === source.id && draft.pendingSave
    );
    proxy.setOnline(false);
    await page.getByRole('status').filter({ hasText: '離線中' }).waitFor();
    await page.reload();
    // Local-first: the app itself opens from the device while offline.
    await page.getByRole('status').filter({ hasText: '離線中' }).waitFor();
    const offlineDraft = (await draftRecords(page)).find(
      (draft) => draft.key === own.key
    );
    assert.equal(offlineDraft.markdown, own.markdown);
    assert.deepEqual(offlineDraft.pendingSave, own.pendingSave);

    let audit = await cacheAudit(page);
    assert(audit.entries.length > 0);
    for (const item of audit.entries) {
      const cached = new URL(item.url);
      // The app page (one HTML file, no note data) is kept for offline launch.
      assert(
        shell.assets.includes(cached.pathname) ||
          cached.pathname === '/__notes-app-shell',
        item.url
      );
      assert.equal(cached.search, '');
      assert.equal(item.privateData, false);
    }
    await page.evaluate(async () => {
      let ok = false;
      try {
        await fetch('/api/workspace/pages');
        ok = true;
      } catch {}
      if (ok) throw new Error('Offline API was unexpectedly served');
    });
    // Offline, so the service worker answers: each app keeps its own icon.
    for (const [route, manifest] of [
      ['/app', '/app.webmanifest'],
      ['/notes', '/manifest.webmanifest'],
      ['/diary', '/diary.webmanifest'],
    ]) {
      // CI once timed out here in Firefox (/diary); list what was pending.
      const pending = new Set();
      const track = (request) => pending.add(request);
      const settle = (request) => pending.delete(request);
      page.on('request', track);
      page.on('requestfinished', settle);
      page.on('requestfailed', settle);
      try {
        await page.goto(`${proxy.origin}${route}`);
      } catch (error) {
        console.error(
          `${route} still loading:`,
          [...pending].map((request) => request.url())
        );
        throw error;
      } finally {
        page.off('request', track);
        page.off('requestfinished', settle);
        page.off('requestfailed', settle);
      }
      assert.equal(
        await page.locator('link[rel="manifest"]').getAttribute('href'),
        manifest,
        route
      );
    }
    proxy.setOnline(true);
    await page.goto(url);
    await page
      .getByText('PWA_PRIVATE_DRAFT must survive offline and updates.', {
        exact: false,
      })
      .first()
      .waitFor();
    await page.evaluate(() => {
      window.__pwaOriginalController = navigator.serviceWorker.controller;
    });
    const before = await page.evaluate(() => performance.timeOrigin);
    await page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('notes-offline-attachments', 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore('files', { keyPath: 'id' });
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('files', 'readwrite');
            const bytes = new TextEncoder().encode(
              'PWA_PRIVATE_QUEUE retained'
            ).buffer;
            tx.objectStore('files').put({
              format: 1,
              id: '00000000-0000-4000-8000-000000000003',
              page: 'pwa-fixture',
              workspaceId: 'personal',
              owner: 'pwa-retained',
              name: 'retained.txt',
              type: 'text/plain',
              size: bytes.byteLength,
              digest: 'a'.repeat(64),
              bytes,
              createdAt: new Date().toISOString(),
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onabort = () => reject(tx.error);
          };
        })
    );
    // An update must not download hashed build assets the old shell holds
    // (the new offline page still arrives: see the offline check below).
    // Start counting before the new files exist; the app may update itself.
    const updateFetches = [];
    // Only the worker's install downloads (cache: 'reload' sends no-cache);
    // the open page may lazily load a chunk of its own meanwhile.
    proxy.setFault(({ url, headers }) => {
      if (/no-cache/i.test(String(headers['cache-control'] ?? '')))
        updateFetches.push(url.pathname);
    });
    const nextVersion = `${shell.version}-next`;
    await writeFile(
      offlineFile,
      originalOffline.replace(
        '</main>',
        '</main><p data-pwa-next>更新後的離線提示</p>'
      )
    );
    await writeFile(
      workerFile,
      originalWorker.replace(
        `"version":"${shell.version}"`,
        `"version":"${nextVersion}"`
      )
    );
    await page.evaluate(async () =>
      (await navigator.serviceWorker.getRegistration()).update()
    );
    await page.waitForFunction(async () =>
      Boolean((await navigator.serviceWorker.getRegistration())?.waiting)
    );
    proxy.setFault(undefined);
    assert.deepEqual(
      updateFetches.filter((file) => file.startsWith('/assets/')),
      []
    );
    // The filter sees the install: unhashed public files are fetched again.
    // Any of them: they download in parallel and the order varies.
    assert(
      updateFetches.some(
        (file) => !file.startsWith('/assets/') && file !== '/notes-sw.js'
      ),
      updateFetches
    );
    await page
      .getByRole('status')
      .filter({ hasText: '新版介面已準備好' })
      .waitFor();
    assert.equal(
      await page.evaluate(
        () =>
          navigator.serviceWorker.controller === window.__pwaOriginalController
      ),
      true
    );
    assert.equal(await page.evaluate(() => performance.timeOrigin), before);
    assert(
      (await draftRecords(page)).some((draft) =>
        draft.markdown.includes('PWA_PRIVATE_DRAFT')
      )
    );
    audit = await cacheAudit(page);
    assert(audit.names.includes(`notes-shell-v1-${shell.version}`));
    assert(audit.names.includes(`notes-shell-v1-${nextVersion}`));
    assert(audit.entries.every((entry) => !entry.privateData));
    const sibling = await context.newPage();
    await sibling.goto(`${proxy.origin}/notes-offline.html`);
    await page.close();
    assert.equal(
      await sibling.evaluate(async () =>
        Boolean((await navigator.serviceWorker.getRegistration()).waiting)
      ),
      true
    );
    await sibling.close();
    // A page opened during the transition may briefly retain the old worker.
    // Close that probe and retry, rather than blocking activation with our own client.
    page = await until(
      async () => {
        const probe = await context.newPage();
        await probe.goto(`${proxy.origin}/notes-offline.html`);
        const old = await probe.evaluate(
          async (name) => (await caches.keys()).includes(name),
          `notes-shell-v1-${shell.version}`
        );
        if (!old) return probe;
        await probe.close();
        await delay(100);
      },
      Boolean,
      { label: 'Natural worker activation after all old clients close' }
    );
    assert(
      (await draftRecords(page)).some((draft) =>
        draft.markdown.includes('PWA_PRIVATE_DRAFT')
      )
    );
    assert.equal(
      await page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('notes-offline-attachments', 1);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction('files');
              const get = tx
                .objectStore('files')
                .get('00000000-0000-4000-8000-000000000003');
              tx.oncomplete = () => {
                db.close();
                resolve(
                  get.result
                    ? new TextDecoder().decode(get.result.bytes)
                    : undefined
                );
              };
              tx.onabort = () => reject(tx.error);
            };
          })
      ),
      'PWA_PRIVATE_QUEUE retained'
    );
    proxy.setOnline(false);
    // Local-first: the updated app opens offline from the device…
    await page.goto(url);
    await page.getByRole('status').filter({ hasText: '離線中' }).waitFor();
    // …and the updated offline page came with the update.
    await page.goto(`${proxy.origin}/notes-offline.html`);
    await page.getByText('更新後的離線提示', { exact: true }).waitFor();
    assert.equal(
      (await cacheAudit(page)).entries.some((entry) => entry.privateData),
      false
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: secure localhost shell, offline notice, no private cache, draft survival and multi-tab waiting update passed`
    );
    await browser.close();
    await proxy.close();
  }
  const insecureBrowser = await fixture.launch(chromium, {
    args: [
      '--host-resolver-rules=MAP notes.test 127.0.0.1',
      '--no-proxy-server',
    ],
  });
  const insecureContext = await insecureBrowser.newContext();
  const insecure = await insecureContext.newPage();
  const insecureErrors = [];
  insecure.on('pageerror', (error) => insecureErrors.push(error.message));
  await insecure.goto(
    `http://notes.test:${new URL(fixture.origin).port}/app?workspace=personal`
  );
  await insecure
    .getByRole('button', { name: '建立筆記', exact: true })
    .waitFor();
  assert.equal(await insecure.evaluate(() => isSecureContext), false);
  assert.deepEqual(insecureErrors, []);
  console.log(
    'HTTP non-localhost: online app works without service worker registration'
  );
  await insecureBrowser.close();
} finally {
  await fixture.close();
}

// Real TLS fixture: trust is scoped to Node's test CA / this disposable browser context.
const certificates = await mkdtemp(path.join(os.tmpdir(), 'notes-pwa-tls-'));
let tlsFixture;
try {
  const cert = path.join(certificates, 'cert.pem'),
    key = path.join(certificates, 'key.pem');
  const config = path.join(certificates, 'openssl.cnf');
  await writeFile(
    config,
    '[req]\ndistinguished_name=dn\nx509_extensions=ext\nprompt=no\n[dn]\nCN=localhost\n[ext]\nsubjectAltName=DNS:localhost,IP:127.0.0.1\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,digitalSignature,keyEncipherment,keyCertSign\nextendedKeyUsage=serverAuth\n'
  );
  await promisify(execFile)('rtk', [
    'proxy',
    'openssl',
    'req',
    '-x509',
    '-newkey',
    'rsa:2048',
    '-nodes',
    '-days',
    '1',
    '-config',
    config,
    '-keyout',
    key,
    '-out',
    cert,
  ]);
  tlsFixture = await createNotesHarness({
    prefix: 'notes-pwa-https-',
    tls: { cert, key },
  });
  const browser = await tlsFixture.launch(chromium, {
    args: ['--ignore-certificate-errors'],
  });
  const context = await browser.newContext({ ignoreHTTPSErrors: true });
  const page = await context.newPage();
  await page.goto(`${tlsFixture.origin}/app?workspace=personal`);
  assert.equal(await page.evaluate(() => isSecureContext), true);
  await ready(page);
  // Chromium can report the registration empty for a moment after activation.
  await page.waitForFunction(
    async () =>
      (await caches.keys()).some((name) => name.startsWith('notes-shell-v1-')),
    undefined,
    { timeout: 15000 }
  );
  console.log(
    'HTTPS: actual TLS, verified Node CA, and service worker installation passed; no OS trust changes'
  );
} finally {
  await tlsFixture?.close();
  await rm(certificates, { recursive: true, force: true });
}
