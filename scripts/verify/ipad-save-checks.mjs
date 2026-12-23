import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

/** Failed fetches are real browser network failures; only the save route is cut,
 * so unrelated background reads do not become WebKit navigation-abort noise. */
export async function checkIpadSave({ page, api, origin, device }) {
  // Private-network HTTP does not expose randomUUID; use the app's fallback,
  // even though this isolated loopback origin is treated as secure by browsers.
  await page.addInitScript(() =>
    Object.defineProperty(crypto, 'randomUUID', {
      configurable: true,
      value: undefined,
    })
  );
  const note = (
    await api('page', {
      frontmatter: {
        title: `iPad save ${device}`,
        workspaceId: 'blog',
        customSave: 'keep',
      },
      markdown: 'Draft start.\n',
    })
  ).post;
  const read = async () => (await api(`page?id=${note.id}`)).post;
  const until = async (predicate, label) => {
    for (let i = 0; i < 100; i++) {
      if (await predicate()) return;
      await delay(100);
    }
    throw Error(`${device}: ${label}`);
  };
  const records = () =>
    page.evaluate(
      () =>
        new Promise((resolve, reject) => {
          const request = indexedDB.open('notes-drafts', 1);
          request.onerror = () => reject(request.error);
          request.onsuccess = () => {
            const db = request.result;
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
        })
    );
  await delay(1000);
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const text = page.locator('.yoopta-editor [data-slate-string]').first();
  await text.waitFor();
  const requests = [];
  let blocked = true;
  const save = async (route) => {
    requests.push(route.request().postDataJSON());
    if (blocked) await route.abort('internetdisconnected');
    else await route.continue();
  };
  await page.route('**/api/workspace/save', save);
  const online = (value) =>
    page.evaluate((value) => {
      Object.defineProperty(navigator, 'onLine', { configurable: true, value });
      window.dispatchEvent(new Event(value ? 'online' : 'offline'));
    }, value);
  const append = async (value) => {
    await text.tap();
    // Let Slate adopt the tapped caret before keys (see ipad-selection-checks).
    await delay(200);
    await page.keyboard.press('Meta+ArrowRight');
    await page.keyboard.type(value);
  };
  const failed = page.locator('.cms-save-status[data-state="failed"]');
  const saved = page.locator('.cms-save-status[data-state="saved"]');
  await online(false);
  await append(' offline');
  await failed.waitFor();
  assert.equal((await read()).markdown, 'Draft start.\n');
  await append(' newest');
  await until(
    async () =>
      (await records()).some(
        (d) =>
          d.page === note.id && d.markdown.includes('newest') && d.pendingSave
      ),
    'latest local draft missing'
  );
  const pending = (await records()).find((d) => d.page === note.id).pendingSave;
  blocked = false;
  await online(true);
  await until(
    async () => (await read()).markdown.includes('offline newest'),
    'reconnected draft never reached server'
  );
  await saved.waitFor();
  assert.equal(requests[0].requestId, pending.requestId);
  assert.equal(
    requests[1].requestId,
    pending.requestId,
    'retry must replay the original receipt'
  );
  assert.equal(requests[1].markdown, requests[0].markdown);
  assert(
    requests.some(
      (r) => r.requestId !== pending.requestId && r.markdown.includes('newest')
    ),
    'newer text needs a separate acknowledged revision'
  );
  await until(
    async () => !(await records()).some((d) => d.page === note.id),
    'confirmed draft not retired'
  );

  // Returning from Safari background/BFCache without a new online event.
  blocked = true;
  await append(' resumed');
  await failed.waitFor();
  const resumeId = requests.at(-1).requestId;
  blocked = false;
  await page.evaluate(() =>
    window.dispatchEvent(
      new PageTransitionEvent('pageshow', { persisted: true })
    )
  );
  await until(
    async () => (await read()).markdown.includes('resumed'),
    'pageshow did not resume pending save'
  );
  await saved.waitFor();
  assert.equal(requests.at(-1).requestId, resumeId);

  blocked = true;
  await append(' visible');
  await failed.waitFor();
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'hidden',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  blocked = false;
  const hiddenRequests = requests.length;
  await delay(3500);
  assert.equal(
    requests.length,
    hiddenRequests,
    'hidden pages must not run retry timers'
  );
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      value: 'visible',
    });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await until(
    async () => (await read()).markdown.includes('visible'),
    'foreground did not resume save'
  );
  await saved.waitFor();

  // A reloaded Safari page resumes its durable pending receipt as well.
  blocked = true;
  await append(' restored');
  await failed.waitFor();
  const restoreId = requests.at(-1).requestId;
  await delay(1100);
  const accept = (dialog) => void dialog.accept();
  page.on('dialog', accept);
  const restoreStart = requests.length;
  await page.reload();
  await text.waitFor();
  await failed.waitFor();
  blocked = false;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await until(
    async () => (await read()).markdown.includes('restored'),
    'restored pending receipt never reached server'
  );
  await saved.waitFor();
  assert.equal(
    requests[restoreStart].requestId,
    restoreId,
    'reload must first confirm the durable original receipt'
  );
  page.off('dialog', accept);

  // A transient outage with navigator.onLine still true also recovers by backoff.
  blocked = true;
  await append(' backoff');
  await failed.waitFor();
  blocked = false;
  await until(
    async () => (await read()).markdown.includes('backoff'),
    'visible-page retry did not recover'
  );
  await saved.waitFor();

  // Conflicts stop automatic retries and preserve both local and server text.
  await online(false);
  blocked = true;
  await append(' local-conflict');
  await failed.waitFor();
  const remote = await read();
  await api('page', {
    path: remote.path,
    revision: remote.revision,
    frontmatter: remote.frontmatter,
    markdown: 'Remote changed independently.\n',
  });
  blocked = false;
  await online(true);
  await page.locator('.cms-save-status[data-state="conflict"]').waitFor();
  const conflictRequests = requests.length;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await delay(3500);
  assert.equal(
    requests.length,
    conflictRequests,
    'conflicts must not loop or overwrite'
  );
  assert.equal((await read()).markdown, 'Remote changed independently.\n');
  assert(
    (await records()).some(
      (d) => d.page === note.id && d.markdown.includes('local-conflict')
    )
  );
  assert.equal((await read()).frontmatter.customSave, 'keep');
  await page.unroute('**/api/workspace/save', save);
  console.log(
    `${device}: reconnect/pageshow/foreground/backoff/reload, immutable receipt, newer edits, durable retirement and conflict stop passed`
  );
}
