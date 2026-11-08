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
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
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
        new URL(request.url()).pathname === '/api/workspace/page'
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
    await page.route('**/api/workspace/page', malformed);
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
    await page.unroute('**/api/workspace/page', malformed);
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
    await page.route('**/api/workspace/page', holdSave);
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
    await page.unroute('**/api/workspace/page', holdSave);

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
    await volatile.route('**/api/workspace/page', failSave);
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
      `${engine.name()}: confirmed writes survive catalog errors, malformed acknowledgements retain drafts, newer edits survive in-flight saves, explicit retry and volatile-storage labels passed.`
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
