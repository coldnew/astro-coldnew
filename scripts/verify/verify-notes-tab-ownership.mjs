import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-tab-owners-'))
);
let server, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://${process.env.TAB_TEST_HOST ?? '127.0.0.1'}:${port}`;
  server = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '0.0.0.0',
        NOTES_PORT: String(port),
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (attempt > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const data = await response.json();
    assert(response.ok, JSON.stringify(data));
    return data;
  };
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    const note = (
      await api('page', {
        frontmatter: {
          title: `Tab owner ${engine.name()}`,
          workspaceId: 'personal',
        },
        markdown: 'Original source\n',
      })
    ).post;
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    context.on('page', (page) => {
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('dialog', (dialog) => void dialog.accept());
    });
    await context.route('**/api/workspace/save', (route) =>
      route.abort('internetdisconnected')
    );
    const url = `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`;
    const parent = await context.newPage();
    await parent.goto(url);
    const ready = (page) =>
      page.getByRole('textbox', { name: '筆記標題', exact: true }).waitFor();
    await ready(parent);
    if (process.env.TAB_TEST_HOST?.startsWith('10.147.')) {
      assert.equal(await parent.evaluate(() => window.isSecureContext), false);
      assert.equal(
        await parent.evaluate(() => typeof navigator.locks),
        'undefined'
      );
    }
    const session = (page) =>
      page.evaluate(() => sessionStorage.getItem('notes-draft-session'));
    const edit = async (page, text) => {
      // The desktop top bar hides the button for the mode already shown.
      const source = page.locator('.cms-tabs button[title="MDX 原始碼"]');
      if ((await source.getAttribute('aria-pressed')) !== 'true')
        await source.click();
      await page.getByLabel('MDX 原始碼', { exact: true }).fill(text);
    };
    const records = (page) =>
      page.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const open = indexedDB.open('notes-drafts', 1);
            open.onsuccess = () => {
              const db = open.result;
              const tx = db.transaction('drafts');
              const all = tx.objectStore('drafts').getAll();
              tx.oncomplete = () => {
                db.close();
                resolve(all.result);
              };
              tx.onerror = () => {
                db.close();
                reject(tx.error);
              };
            };
            open.onerror = () => reject(open.error);
          })
      );
    // Since 6408b215 a predecessor's draft is read without taking its writer
    // slot: it is offered and only loaded when chosen.
    const restoreOffered = async (page, text) => {
      const offer = page.locator('.cms-draft-offer');
      await offer.waitFor();
      assert(
        !(await page.locator('[data-yoopta-block-id]').allTextContents())
          .join('\n')
          .includes(text),
        'a predecessor draft is not loaded before it is chosen'
      );
      await offer
        .getByRole('button', { name: '還原草稿', exact: true })
        .click();
      await page.getByText('已還原本機草稿').first().waitFor();
    };
    const parentSession = await session(parent);
    await edit(parent, 'Parent unsaved branch');
    await parent
      .getByRole('alert', { name: '待確認儲存', exact: true })
      .waitFor();
    const popupReady = context.waitForEvent('page');
    await parent.evaluate((url) => {
      window.open(url, '_blank');
    }, url);
    const popup = await popupReady;
    await ready(popup);
    await restoreOffered(popup, 'Parent unsaved branch');
    assert(
      (await popup.locator('[data-yoopta-block-id]').allTextContents())
        .join('\n')
        .includes('Parent unsaved branch'),
      'the copy starts from the parent pending content'
    );
    assert(
      (await records(parent)).some(
        (draft) =>
          draft.session === parentSession &&
          draft.markdown === 'Parent unsaved branch'
      ),
      'reading a copied predecessor must not move the original active draft'
    );
    assert.notEqual(
      await session(popup),
      parentSession,
      'a real opener clone must not own the parent draft namespace'
    );

    // A browser's Duplicate Tab can have no opener. Copy the actual storage
    // snapshot into a new context before app startup, not merely an arbitrary ID.
    const snapshot = await parent.evaluate(() =>
      Object.fromEntries(Object.entries(sessionStorage))
    );
    const clone = await context.newPage();
    await clone.addInitScript((values) => {
      if (window !== window.top) return;
      if (sessionStorage.getItem('fixture-storage-copied')) {
        sessionStorage.removeItem('notes-draft-handoff');
        return;
      }
      for (const [key, value] of Object.entries(values))
        sessionStorage.setItem(key, value);
      sessionStorage.setItem('fixture-storage-copied', '1');
    }, snapshot);
    await clone.goto(url);
    await ready(clone);
    const cloneSession = await session(clone);
    assert.notEqual(
      cloneSession,
      parentSession,
      'a no-opener copy cannot share the active namespace'
    );
    assert.notEqual(cloneSession, await session(popup));
    await edit(parent, 'Parent unsaved branch');
    await edit(popup, 'Popup unsaved branch');
    await edit(clone, 'Duplicated unsaved branch');
    const branches = [
      [parentSession, 'Parent unsaved branch'],
      [await session(popup), 'Popup unsaved branch'],
      [cloneSession, 'Duplicated unsaved branch'],
    ];
    const deadline = Date.now() + 10000;
    let all = [];
    while (Date.now() < deadline) {
      all = await records(parent);
      if (
        branches.every(([id, text]) =>
          all.some((draft) => draft.session === id && draft.markdown === text)
        )
      )
        break;
      await delay(100);
    }
    for (const [id, text] of branches)
      assert(
        all.some((draft) => draft.session === id && draft.markdown === text),
        `independent persisted branch ${id}`
      );
    // Reload recovers the same branch, with a fresh writer when no handoff exists.
    await popup.reload();
    await ready(popup);
    const reloadedPopupSession = await session(popup);
    assert.notEqual(reloadedPopupSession, parentSession);
    assert.notEqual(reloadedPopupSession, cloneSession);
    await popup.getByText('已還原此分頁未儲存的內容').first().waitFor();
    await popup
      .getByRole('button', { name: 'MDX 原始碼', exact: true })
      .click();
    assert(
      (
        await popup.getByLabel('MDX 原始碼', { exact: true }).innerText()
      ).includes(branches[1][1])
    );
    assert.equal(await session(parent), parentSession);
    await clone.reload();
    await ready(clone);

    // Since 918edb9f a free lifetime lock proves the reloaded document's
    // predecessor is gone, so its writer slot is reused. Without Web Locks
    // (non-secure origins) a missing handoff still forces a new writer.
    const lifetimeLocks = await clone.evaluate(
      () => typeof navigator.locks !== 'undefined'
    );
    if (lifetimeLocks) {
      assert.equal(
        await session(clone),
        cloneSession,
        'no handoff: a held lifetime lock keeps the same writer'
      );
      await clone.getByText('已還原此分頁未儲存的內容').first().waitFor();
    } else {
      assert.notEqual(
        await session(clone),
        cloneSession,
        'no handoff: allocate a new writer'
      );
      await restoreOffered(clone, branches[2][1]);
    }
    await clone
      .getByRole('button', { name: 'MDX 原始碼', exact: true })
      .click();
    assert(
      (
        await clone.getByLabel('MDX 原始碼', { exact: true }).innerText()
      ).includes(branches[2][1])
    );
    if (lifetimeLocks)
      assert(
        (await records(clone)).some(
          (draft) =>
            draft.session === cloneSession && draft.markdown === branches[2][1]
        ),
        'the proven writer keeps its own draft'
      );
    else
      assert(
        (await records(clone)).some(
          (draft) =>
            (draft.retained || draft.session === cloneSession) &&
            draft.markdown === branches[2][1]
        ),
        'unproven predecessor stays as an independent snapshot'
      );

    // Two documents compete for the same provably released namespace. Exactly
    // one can acquire it; the transaction forces the other to fork.
    const releasedSession = randomUUID(),
      releasedOwner = randomUUID();
    await parent.evaluate(
      async ({ session, owner }) => {
        const db = await new Promise((resolve, reject) => {
          const open = indexedDB.open('notes-draft-owners', 1);
          open.onsuccess = () => resolve(open.result);
          open.onerror = () => reject(open.error);
        });
        await new Promise((resolve, reject) => {
          const transaction = db.transaction('owners', 'readwrite');
          transaction.objectStore('owners').put({ session, owner });
          transaction.oncomplete = resolve;
          transaction.onerror = () => reject(transaction.error);
        });
        db.close();
      },
      { session: releasedSession, owner: releasedOwner }
    );
    const contenders = await Promise.all([
      context.newPage(),
      context.newPage(),
    ]);
    for (const contender of contenders)
      await contender.addInitScript(
        ({ session, owner }) => {
          if (window !== window.top) return;
          sessionStorage.setItem('notes-draft-session', session);
          sessionStorage.setItem(
            'notes-draft-handoff',
            JSON.stringify({ session, owner })
          );
        },
        { session: releasedSession, owner: releasedOwner }
      );
    await Promise.all(contenders.map((page) => page.goto(url)));
    await Promise.all(contenders.map(ready));
    const acquired = await Promise.all(contenders.map(session));
    assert.notEqual(acquired[0], acquired[1]);
    assert.equal(acquired.filter((id) => id === releasedSession).length, 1);
    // Each tab keeps one event stream and browsers allow six HTTP/1.1
    // connections per server (see workspace-events.ts). A sixth open tab gets
    // no connection for its requests in Firefox, so release the finished ones.
    await Promise.all(contenders.map((page) => page.close()));

    // A cached/frozen document retains ownership; lack of a heartbeat never
    // permits a new writer to reuse its key.
    await parent.evaluate(() =>
      dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }))
    );
    const cachedClone = await context.newPage();
    await cachedClone.addInitScript((values) => {
      if (window !== window.top) return;
      for (const [key, value] of Object.entries(values))
        sessionStorage.setItem(key, value);
    }, snapshot);
    await cachedClone.goto(url);
    await ready(cachedClone);
    assert.notEqual(await session(cachedClone), parentSession);
    assert.equal(await session(parent), parentSession);

    // Unavailable ownership storage falls back to a fresh document namespace,
    // and preserves synchronous annotation recovery in this tab's storage copy.
    const fallbackContext = await browser.newContext();
    fallbackContext.on('page', (page) =>
      page.on('pageerror', (error) => errors.push(error.message))
    );
    await fallbackContext.addInitScript(() => {
      const open = IDBFactory.prototype.open;
      IDBFactory.prototype.open = function (name, ...args) {
        if (name === 'notes-draft-owners')
          throw new DOMException(
            'Fixture ownership unavailable',
            'SecurityError'
          );
        return open.call(this, name, ...args);
      };
    });
    const fallbackParent = await fallbackContext.newPage();
    await fallbackParent.goto(url);
    await ready(fallbackParent);
    const fallbackParentSession = await session(fallbackParent);
    const journal = `notes-annotation-composer:annotation:personal:fixture|${fallbackParentSession}`;
    const journalValue = JSON.stringify({
      version: 99,
      private: 'preserve this synchronous recovery',
    });
    await fallbackParent.evaluate(
      ({ key, value }) => sessionStorage.setItem(key, value),
      { key: journal, value: journalValue }
    );
    const fallbackOpened = fallbackContext.waitForEvent('page');
    await fallbackParent.evaluate((url) => {
      window.open(url, '_blank');
    }, url);
    const fallbackChild = await fallbackOpened;
    await ready(fallbackChild);
    const fallbackChildSession = await session(fallbackChild);
    assert.notEqual(fallbackChildSession, fallbackParentSession);
    assert.equal(
      await fallbackChild.evaluate(
        (key) => sessionStorage.getItem(key),
        journal.replace(fallbackParentSession, fallbackChildSession)
      ),
      journalValue
    );
    assert.equal(
      await fallbackParent.evaluate(
        (key) => sessionStorage.getItem(key),
        journal
      ),
      journalValue
    );
    await fallbackContext.close();
    const timedContext = await browser.newContext();
    timedContext.on('page', (page) =>
      page.on('pageerror', (error) => errors.push(error.message))
    );
    await timedContext.addInitScript(() => {
      if (window !== window.top) return;
      const open = IDBFactory.prototype.open;
      window.fixtureOwnerOpen = () =>
        new Promise((resolve, reject) => {
          const request = open.call(indexedDB, 'notes-draft-owners', 1);
          request.onupgradeneeded = () =>
            request.result.createObjectStore('owners', { keyPath: 'session' });
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      IDBFactory.prototype.open = function (name, ...args) {
        if (name !== 'notes-draft-owners')
          return open.call(this, name, ...args);
        window.fixtureOwnerStarted = performance.now();
        window.fixtureOwnerPending = new EventTarget();
        return window.fixtureOwnerPending;
      };
    });
    const timed = await timedContext.newPage();
    await timed.goto(url);
    await timed.getByText('正在準備本機草稿…', { exact: true }).waitFor();
    assert.equal(
      await timed
        .getByRole('textbox', { name: '筆記標題', exact: true })
        .count(),
      0,
      'no editor writes before namespace isolation'
    );
    await ready(timed);
    assert(
      await timed.evaluate(
        () => performance.now() - window.fixtureOwnerStarted >= 4900
      ),
      'real 5s ownership deadline'
    );
    const timedSession = await session(timed);
    assert.equal(
      await timed.evaluate(async () => {
        const db = await window.fixtureOwnerOpen();
        window.fixtureOwnerPending.result = db;
        window.fixtureOwnerPending.onsuccess();
        const check = await window.fixtureOwnerOpen();
        const count = await new Promise((resolve) => {
          const request = check
            .transaction('owners')
            .objectStore('owners')
            .count();
          request.onsuccess = () => resolve(request.result);
        });
        check.close();
        return count;
      }),
      0,
      'late opening cannot claim the stale namespace'
    );
    assert.equal(await session(timed), timedSession);
    await timedContext.close();
    assert.equal(
      (await api(`page?id=${note.id}`)).post.revision,
      note.revision
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: actual opener copy, no-opener storage clone, independent persisted branches, predecessor recovery, atomic handoff, unavailable storage and real 5s deadline, source unchanged passed (${origin}).`
    );
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
