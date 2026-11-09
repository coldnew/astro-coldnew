import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-save-state-'))
);
let server, browser;
const terminateServer = async () => {
  if (!server) return;
  const exited =
    server.exitCode === null
      ? new Promise((resolve) => server.once('exit', resolve))
      : Promise.resolve();
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await exited;
};
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  const finder = createServer();
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  const startServer = async () => {
    server = spawn(
      'rtk',
      ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
      {
        env: {
          ...process.env,
          WORKSPACE_DIR: root,
          PUBLICATION_DIR: path.join(root, 'publications'),
          NOTES_HOST: '127.0.0.1',
          NOTES_PORT: String(port),
        },
        stdio: 'pipe',
        detached: true,
      }
    );
    let logs = '';
    server.stderr.on('data', (c) => (logs += c));
    for (let i = 0; ; i++) {
      try {
        if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
      } catch {}
      if (i > 160) throw Error(logs);
      await delay(100);
    }
  };
  await startServer();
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

  // The reliable save API can be retried before the editor adopts it.
  const reliableRequest = {
    requestId: randomUUID(),
    frontmatter: { title: 'Reliable API fixture', workspaceId: 'personal' },
    markdown: 'Reliable API body',
  };
  const reliableFirst = await api('save', reliableRequest);
  const reliableReplay = await api('save', reliableRequest);
  assert.equal(reliableReplay.requestId, reliableRequest.requestId);
  assert.equal(reliableReplay.replayed, true);
  assert.equal(reliableReplay.post.id, reliableFirst.post.id);
  assert.equal(
    reliableReplay.post.previewUrl,
    `/preview?page=${encodeURIComponent(reliableFirst.post.id)}`
  );
  assert.equal(
    (await api('pages')).posts.filter(
      (post) => post.id === reliableFirst.post.id
    ).length,
    1
  );
  const until = async (read, predicate, label) => {
    for (let i = 0; i < 80; i++) {
      const result = await read();
      if (predicate(result)) return result;
      await delay(100);
    }
    throw new Error(`${label} not observed`);
  };
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    browser = await engine.launch();
    const sharedContext = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await sharedContext.newPage();
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => void dialog.accept());
    const note = (
      await api('page', {
        frontmatter: {
          title: `Save ${engine.name()}`,
          workspaceId: 'personal',
          custom: { keep: 'unknown' },
        },
        markdown: 'Original body.\n',
      })
    ).post;
    const read = async () =>
      (await api(`page?path=${encodeURIComponent(note.path)}`)).post;
    const openSource = async (target = page) => {
      await target.goto(
        `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
      );
      await target.getByLabel('筆記標題', { exact: true }).waitFor();
      await target
        .getByRole('button', { name: 'MDX 原始碼', exact: true })
        .click();
      return target.getByLabel('MDX 原始碼', { exact: true });
    };
    const draftRecords = async (target = page) =>
      target.evaluate(
        () =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open('notes-drafts', 1);
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const transaction = db.transaction('drafts');
              const all = transaction.objectStore('drafts').getAll();
              all.onsuccess = () => resolve(all.result);
              all.onerror = () => reject(all.error);
              transaction.oncomplete = () => db.close();
            };
          })
      );
    let source = await openSource();
    await page
      .locator('.cms-sidebar [data-page-path]')
      .filter({ hasText: note.frontmatter.title })
      .waitFor();
    const status = page.locator('.cms-save-status');
    let posts = 0;
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        ['/api/workspace/page', '/api/workspace/save'].includes(
          new URL(request.url()).pathname
        )
      )
        posts++;
    });
    let releaseCatalog;
    const catalogGate = new Promise((resolve) => {
      releaseCatalog = resolve;
    });
    const failList = async (route) => {
      await catalogGate;
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture list unavailable' }),
      });
    };
    await page.route('**/api/workspace/pages', failList);
    await source.fill('Confirmed body despite list failure.\n');
    await until(
      read,
      (post) => post.markdown.includes('Confirmed body'),
      'server acknowledgement'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.equal(
      await page.getByLabel('切換工作區', { exact: true }).isEnabled(),
      true,
      'catalog refresh must not hold the write lock'
    );
    releaseCatalog();
    await page
      .getByText('上一筆儲存已確認，但頁面清單更新失敗。可以只重新整理清單。', {
        exact: false,
      })
      .waitFor();
    assert.equal(await status.getAttribute('data-state'), 'saved');
    assert.equal(await status.textContent(), '筆記已儲存');
    assert.deepEqual((await read()).frontmatter.custom, { keep: 'unknown' });
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await page.unroute('**/api/workspace/pages', failList);
    const beforeRefresh = posts;
    await page
      .getByRole('button', { name: '重新整理清單', exact: true })
      .click();
    await page.locator('.cms-save-notice').waitFor({ state: 'detached' });
    assert.equal(
      posts,
      beforeRefresh,
      'list retry must not resubmit a confirmed save'
    );
    await page.setViewportSize({ width: 1280, height: 900 });

    // A 200 response without a real revision cannot clear the local draft.
    source = await openSource();
    const prior = await read();
    const malformed = (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 200,
            contentType: 'application/json',
            body: JSON.stringify({ post: { ...prior, revision: '' } }),
          })
        : route.continue();
    await page.route('**/api/workspace/{page,save}', malformed);
    await source.fill('Keep draft after malformed acknowledgement.\n');
    await page
      .getByText(
        '伺服器沒有回傳有效的儲存確認；完成狀態尚未確認，草稿仍保留。',
        { exact: true }
      )
      .waitFor();
    assert.equal(await status.getAttribute('data-state'), 'failed');
    assert.equal((await read()).revision, prior.revision);
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.page === note.id && draft.markdown.includes('malformed')
        ),
      'retained draft'
    );
    await page.unroute('**/api/workspace/{page,save}', malformed);
    // Explicitly retire this test draft before the next independent scenario.
    await page.evaluate(
      (id) =>
        new Promise((resolve) => {
          const request = indexedDB.open('notes-drafts', 1);
          request.onsuccess = () => {
            const db = request.result;
            const tx = db.transaction('drafts', 'readwrite');
            const all = tx.objectStore('drafts').getAll();
            all.onsuccess = () => {
              for (const draft of all.result)
                if (draft.page === id)
                  tx.objectStore('drafts').delete(draft.key);
            };
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
          };
        }),
      note.id
    );

    // The first acknowledgement must not retire edits made while it was in flight.
    source = await openSource();
    let releaseFirst;
    const firstGate = new Promise((resolve) => {
      releaseFirst = resolve;
    });
    let first = true;
    let allowNext = false;
    const holdSave = async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      if (first) {
        first = false;
        const response = await route.fetch();
        await firstGate;
        await route.fulfill({ response });
      } else if (!allowNext)
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Fixture second save unavailable' }),
        });
      else await route.continue();
    };
    await page.route('**/api/workspace/{page,save}', holdSave);
    await source.fill('First submitted version.\n');
    await until(
      read,
      (post) => post.markdown.includes('First submitted'),
      'first request committed'
    );
    await source.fill('Newest edit must stay recoverable.\n');
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.page === note.id && draft.markdown.includes('Newest edit')
        ),
      'newer durable draft'
    );
    assert.equal(await status.getAttribute('data-state'), 'saving');
    await page.getByRole('button', { name: '垃圾桶', exact: true }).click();
    await page
      .getByText('正在儲存或上傳，請稍候再開啟垃圾桶。', { exact: true })
      .waitFor();
    assert(
      (await source.textContent()).includes(
        'Newest edit must stay recoverable.'
      )
    );
    assert(!new URL(page.url()).searchParams.has('view'));
    releaseFirst();
    await page
      .getByText('503: Fixture second save unavailable', { exact: true })
      .waitFor();
    assert.equal(await status.getAttribute('data-state'), 'failed');
    assert((await read()).markdown.includes('First submitted'));
    assert(
      (await draftRecords()).some(
        (draft) =>
          draft.page === note.id && draft.markdown.includes('Newest edit')
      )
    );
    allowNext = true;
    await source.focus();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
    );
    await until(
      read,
      (post) => post.markdown.includes('Newest edit'),
      'explicit retry'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    await until(
      draftRecords,
      (drafts) => !drafts.some((draft) => draft.page === note.id),
      'confirmed draft retirement'
    );
    await page.unroute('**/api/workspace/{page,save}', holdSave);

    // A slow page read must not save the old editor into the newly selected page.
    const other = (
      await api('page', {
        frontmatter: {
          title: `Navigation ${engine.name()}`,
          workspaceId: 'personal',
        },
        markdown: 'Other document stays unchanged.\n',
      })
    ).post;
    source = await openSource();
    const otherButton = page.getByRole('button', {
      name: other.frontmatter.title,
      exact: true,
    });
    await otherButton.waitFor();
    let releaseNavigation;
    const navigationGate = new Promise((resolve) => {
      releaseNavigation = resolve;
    });
    let startedNavigation;
    const navigationStarted = new Promise((resolve) => {
      startedNavigation = resolve;
    });
    const slowRead = async (route) => {
      if (
        route.request().method() === 'GET' &&
        new URL(route.request().url()).searchParams.get('path') === other.path
      ) {
        startedNavigation();
        await navigationGate;
      }
      await route.continue();
    };
    await page.route('**/api/workspace/page?*', slowRead);
    const navigationBase = await read();
    await source.fill('Local draft before navigating.\n');
    await otherButton.click();
    await navigationStarted;
    await source.fill('Latest draft typed while the other page loads.\n');
    const beforeNavigationSave = posts;
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
    );
    await delay(1200);
    assert.equal(
      posts,
      beforeNavigationSave,
      'a page read pauses writes from the old editor'
    );
    releaseNavigation();
    await until(
      () => page.getByLabel('筆記標題', { exact: true }).inputValue(),
      (value) => value === other.frontmatter.title,
      'target page loaded'
    );
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.page === note.id &&
            draft.markdown.includes('Latest draft typed')
        ),
      'last edit retained before page replacement'
    );
    const navigationDraft = (await draftRecords()).find(
      (draft) => draft.page === note.id
    );
    assert.deepEqual(
      navigationDraft.base,
      {
        revision: navigationBase.revision,
        markdown: navigationBase.markdown,
        frontmatter: navigationBase.frontmatter,
      },
      'the draft keeps the actual original source rather than its new local text'
    );
    assert.equal(
      (await api(`page?path=${encodeURIComponent(other.path)}`)).post.markdown,
      other.markdown
    );
    await page.unroute('**/api/workspace/page?*', slowRead);
    await page
      .getByRole('button', { name: note.frontmatter.title, exact: true })
      .click();
    await until(
      read,
      (post) => post.markdown.includes('Latest draft typed'),
      'restored navigation draft saved'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();

    assert((await read()).frontmatter.custom.keep === 'unknown');

    // A failed page read leaves the source document and its URL intact.
    source = await openSource();
    const failedRead = (route) =>
      route.request().method() === 'GET' &&
      new URL(route.request().url()).searchParams.get('path') === other.path
        ? route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Fixture navigation unavailable' }),
          })
        : route.continue();
    await page.route('**/api/workspace/page?*', failedRead);
    await page
      .getByRole('button', { name: other.frontmatter.title, exact: true })
      .click();
    await page
      .getByText(
        '無法開啟筆記，原內容與草稿仍保留：503: Fixture navigation unavailable',
        { exact: true }
      )
      .waitFor();
    assert.equal(new URL(page.url()).searchParams.get('path'), note.path);
    assert((await source.textContent()).includes('Latest draft typed'));
    await page.unroute('**/api/workspace/page?*', failedRead);

    // Lost acknowledgements replay the original request after reload, before newer edits.
    source = await openSource();
    const lostRequests = [];
    let dropAcknowledgement = true;
    const loseAck = async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      lostRequests.push(route.request().postDataJSON());
      if (dropAcknowledgement) {
        dropAcknowledgement = false;
        await route.fetch();
        await route.abort('failed');
      } else await route.continue();
    };
    await page.route('**/api/workspace/{page,save}', loseAck);
    await source.fill('Committed with lost acknowledgement.\n');
    const failurePanel = page.getByRole('alert', {
      name: '待確認儲存',
      exact: true,
    });
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    await until(
      read,
      (post) => post.markdown.includes('Committed with lost'),
      'lost acknowledgement committed'
    );
    await source.fill('Newer edit after lost acknowledgement.\n');
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.page === note.id &&
            draft.markdown.includes('Newer edit') &&
            draft.pendingSave?.requestId === lostRequests[0].requestId
        ),
      'durable immutable pending request'
    );
    await page.reload();
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    source = page.getByLabel('MDX 原始碼', { exact: true });
    assert((await source.textContent()).includes('Newer edit'));
    await delay(1100);
    assert.equal(
      lostRequests.length,
      1,
      'reload must wait for explicit confirmation'
    );
    assert.equal(
      await page
        .getByRole('button', { name: '重新載入磁碟版本', exact: true })
        .count(),
      0,
      'own unconfirmed write is not automatically treated as an external conflict'
    );
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    await until(
      read,
      (post) => post.markdown.includes('Newer edit after'),
      'newer edit follows recovered acknowledgement'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.equal(lostRequests[0].requestId, lostRequests[1].requestId);
    assert.equal(lostRequests[0].markdown, lostRequests[1].markdown);
    assert.notEqual(lostRequests[2].requestId, lostRequests[0].requestId);
    await page.unroute('**/api/workspace/{page,save}', loseAck);

    // A new note survives reload after creation without a second file or a second identity.
    await page.goto(`${origin}/app?workspace=personal`);
    const newRequests = [];
    let created;
    let loseCreation = true;
    const loseCreateAck = async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      newRequests.push(route.request().postDataJSON());
      if (loseCreation) {
        loseCreation = false;
        const response = await route.fetch();
        created = (await response.json()).post;
        await route.abort('failed');
      } else await route.continue();
    };
    await page.route('**/api/workspace/{page,save}', loseCreateAck);
    await page.getByRole('button', { name: '建立筆記', exact: true }).click();
    const newTitle = `Lost create ${engine.name()}`;
    await page.getByLabel('筆記標題', { exact: true }).fill(newTitle);
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    await page
      .getByLabel('MDX 原始碼', { exact: true })
      .fill('Created once, acknowledgement lost.\n');
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    assert(created?.id);
    await page.reload();
    const unsavedNew = page.getByRole('region', {
      name: '未儲存的新筆記',
      exact: true,
    });
    await unsavedNew.getByText(newTitle, { exact: true }).waitFor();
    await unsavedNew
      .getByRole('button', { name: '繼續編輯', exact: true })
      .click();
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    await delay(1100);
    assert.equal(newRequests.length, 1);
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.equal(newRequests[0].requestId, newRequests[1].requestId);
    const matches = (await api('pages')).posts.filter(
      (post) => post.title === newTitle
    );
    assert.equal(matches.length, 1);
    assert.equal(matches[0].id, created.id);
    assert.equal(new URL(page.url()).searchParams.get('path'), created.path);
    await page.unroute('**/api/workspace/{page,save}', loseCreateAck);
    await page.goto(`${origin}/app?workspace=personal`);
    await page
      .getByRole('heading', { name: '個人筆記', exact: true })
      .waitFor();
    assert.equal(
      await page
        .getByRole('region', { name: '未儲存的新筆記', exact: true })
        .count(),
      0
    );

    // The first save changes the file path, not the editor instance or caret.
    await page.goto(`${origin}/app?workspace=personal`);
    let releaseCreation;
    const creationGate = new Promise((resolve) => {
      releaseCreation = resolve;
    });
    let firstCreation = true;
    let editingCreated;
    const holdCreation = async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      if (firstCreation) {
        firstCreation = false;
        const response = await route.fetch();
        editingCreated = (await response.json()).post;
        await creationGate;
        await route.fulfill({ response });
      } else await route.continue();
    };
    await page.route('**/api/workspace/{page,save}', holdCreation);
    await page.getByRole('button', { name: '建立筆記', exact: true }).click();
    await page
      .getByLabel('筆記標題', { exact: true })
      .fill(`Caret create ${engine.name()}`);
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    const creatingSource = page.getByLabel('MDX 原始碼', { exact: true });
    await creatingSource.fill('Original new-note text.\n');
    await until(
      async () => editingCreated,
      Boolean,
      'new file created before acknowledgement'
    );
    await creatingSource.fill(
      'Newer text while the first creation is in flight.\n'
    );
    await page.evaluate(() => {
      window.__originalSourceElement = document.querySelector(
        '[aria-label="MDX 原始碼"]'
      );
    });
    releaseCreation();
    await until(
      async () =>
        (await api(`page?path=${encodeURIComponent(editingCreated.path)}`))
          .post,
      (post) => post.markdown.includes('Newer text'),
      'new note latest edit'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert(
      await page.evaluate(
        () =>
          window.__originalSourceElement ===
          document.querySelector('[aria-label="MDX 原始碼"]')
      ),
      'a new file path must not remount the source editor'
    );
    assert(
      await creatingSource.evaluate(
        (element) => element === document.activeElement
      )
    );
    await page.unroute('**/api/workspace/{page,save}', holdCreation);

    // The browser timeout releases the writer without discarding its original nonce.
    source = await openSource();
    await page.clock.install();
    const timedRequests = [];
    let releaseResponse;
    const responseGate = new Promise((resolve) => {
      releaseResponse = resolve;
    });
    let holdResponse = true;
    const delayedResponse = async (route) => {
      if (route.request().method() !== 'POST') return route.continue();
      timedRequests.push(route.request().postDataJSON());
      if (holdResponse) {
        holdResponse = false;
        const response = await route.fetch();
        await responseGate;
        await route.fulfill({ response }).catch(() => {});
      } else await route.continue();
    };
    await page.route('**/api/workspace/{page,save}', delayedResponse);
    await source.fill('Timeout after server commit.\n');
    await until(
      read,
      (post) => post.markdown.includes('Timeout after server'),
      'timed request committed'
    );
    await page.clock.fastForward(31000);
    await failurePanel
      .getByText(
        '儲存等待逾時，伺服器可能已寫入；請用原請求重試確認，草稿仍保留。',
        { exact: true }
      )
      .waitFor();
    assert.equal(
      await page.getByLabel('切換工作區', { exact: true }).isEnabled(),
      true
    );
    releaseResponse();
    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert.equal(timedRequests[0].requestId, timedRequests[1].requestId);
    await page.unroute('**/api/workspace/{page,save}', delayedResponse);
    await page.clock.resume();
    await page.setViewportSize({ width: 1280, height: 900 });

    // Reconnection is explicit and preserves the same pending request.
    source = await openSource();
    await page.context().setOffline(true);
    await source.fill('Reconnect and confirm this version.\n');
    await failurePanel
      .getByText('目前離線；連線恢復後可重試確認。', { exact: true })
      .waitFor();
    const offlineSession = await page.evaluate(() =>
      sessionStorage.getItem('notes-draft-session')
    );
    const offlineKey = `${note.id}|${offlineSession}`;
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.key === offlineKey &&
            draft.markdown.includes('Reconnect and confirm') &&
            draft.pendingSave?.requestId
        ),
      'current writer offline request'
    );
    const offlineDraft = (await draftRecords()).find(
      (draft) => draft.key === offlineKey
    );
    assert(offlineDraft.pendingSave?.requestId);
    await page.context().setOffline(false);
    await failurePanel
      .getByText('可重試與伺服器核對原請求，再儲存後續修改。', { exact: true })
      .waitFor();
    const requestsBeforeRetry = posts;
    await delay(1100);
    assert.equal(
      posts,
      requestsBeforeRetry,
      'reconnection must not send an unreviewed second request'
    );
    const nextSave = page.waitForRequest(
      (request) =>
        request.method() === 'POST' &&
        ['/api/workspace/page', '/api/workspace/save'].includes(
          new URL(request.url()).pathname
        )
    );
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    assert.equal(
      (await nextSave).postDataJSON().requestId,
      offlineDraft.pendingSave.requestId
    );
    await until(
      read,
      (post) => post.markdown.includes('Reconnect and confirm'),
      'reconnected save'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();

    // Restoring another session cannot retire that session's subsequent edits.
    source = await openSource();
    const rejectOrigin = (route) =>
      route.request().method() === 'POST'
        ? route.abort('internetdisconnected')
        : route.continue();
    await page.route('**/api/workspace/{page,save}', rejectOrigin);
    await source.fill('Shared original draft before restoration.\n');
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    const originalDraft = (await draftRecords()).find(
      (draft) => draft.key === offlineKey
    );
    assert(originalDraft.version);
    const adopter = await page.context().newPage();
    adopter.on('pageerror', (error) => errors.push(error.message));
    adopter.on('dialog', (dialog) => void dialog.accept());
    await openSource(adopter);
    await adopter
      .locator('.cms-draft-offer')
      .getByRole('button', { name: '還原草稿', exact: true })
      .click();
    await adopter
      .getByRole('alert', { name: '待確認儲存', exact: true })
      .getByRole('button', { name: '重試儲存', exact: true })
      .waitFor();
    await source.fill(
      'Original session wrote a newer draft after restoration.\n'
    );
    await until(
      draftRecords,
      (drafts) =>
        drafts.some(
          (draft) =>
            draft.key === originalDraft.key &&
            draft.version !== originalDraft.version &&
            draft.markdown.includes('newer draft')
        ),
      'new original-session draft'
    );
    await adopter
      .getByRole('alert', { name: '待確認儲存', exact: true })
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    await adopter.locator('.cms-save-status[data-state="saved"]').waitFor();
    assert(
      (await draftRecords()).some(
        (draft) =>
          draft.key === originalDraft.key &&
          draft.markdown.includes('newer draft')
      ),
      'another tab acknowledgement must preserve the original tab newer draft'
    );
    await adopter.close();
    await page.unroute('**/api/workspace/{page,save}', rejectOrigin);
    await failurePanel
      .getByRole('button', { name: '重試儲存', exact: true })
      .click();
    await until(
      read,
      (post) => post.markdown.includes('Original session wrote a newer'),
      'original session newer draft saved'
    );
    await page.locator('.cms-save-status[data-state="saved"]').waitFor();

    // Memory fallback must never be labelled as durable device storage.
    const blocked = await browser.newContext();
    await blocked.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', {
        value: {
          open() {
            throw new Error('Fixture IndexedDB blocked');
          },
        },
      });
    });
    const volatile = await blocked.newPage();
    volatile.on('pageerror', (error) => errors.push(error.message));
    volatile.on('dialog', (dialog) => void dialog.accept());
    const failSave = (route) =>
      route.request().method() === 'POST'
        ? route.fulfill({
            status: 503,
            contentType: 'application/json',
            body: JSON.stringify({ error: 'Fixture save unavailable' }),
          })
        : route.continue();
    await volatile.route('**/api/workspace/{page,save}', failSave);
    const volatileSource = await openSource(volatile);
    const savedRevision = (await read()).revision;
    await volatileSource.fill('Volatile only draft.\n');
    await volatile
      .getByText('尚未儲存 · 無法暫存在此裝置', { exact: true })
      .waitFor();
    await volatile.locator('.cms-save-status[data-state="failed"]').waitFor();
    await volatile
      .getByText(
        '目前修改只在此分頁的記憶體中；關閉或重新整理可能遺失。請先儲存到伺服器，或複製內容備份。',
        { exact: true }
      )
      .waitFor();
    assert.equal((await read()).revision, savedRevision);
    assert.equal(
      await volatile
        .getByText('尚未儲存 · 已暫存在此裝置', { exact: true })
        .count(),
      0
    );
    await blocked.close();
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${engine.name()}: confirmed writes survive catalog errors, malformed acknowledgements retain drafts, newer edits survive in-flight saves, lost acknowledgements, reload-safe creation, timeout, reconnection, explicit retry and volatile-storage labels passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/save-state-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await terminateServer();
  await rm(root, { recursive: true, force: true });
}
