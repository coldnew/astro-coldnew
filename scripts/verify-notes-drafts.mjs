import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { hideServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-drafts-'))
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
  await new Promise((r) => finder.listen(0, '127.0.0.1', r));
  const port = finder.address().port;
  await new Promise((r) => finder.close(r));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
      },
      stdio: 'pipe',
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `Drafts ${name}` }))
      .workspace.id;
    const create = async (title, markdown) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId: workspace },
          markdown,
        })
      ).post;
    const note = await create('Draft target', 'Server body.\n');
    const other = await create('Stale target', 'Original server text.\n');
    const read = async (id) =>
      (await api('pages')).posts.find((post) => post.id === id);
    const url = (post) =>
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(post.path)}`;
    const profile = await mkdtemp(path.join(os.tmpdir(), `drafts-${name}-`));
    let context;
    const launch = async () => {
      context = await engine.launchPersistentContext(profile, {
        viewport: { width: 1280, height: 900 },
      });
      if (engine.name() === 'firefox') await hideServiceWorker(context);
      browser = context;
      return context;
    };
    const errors = [];
    const open = async (target) => {
      const page = await context.newPage();
      page.on('pageerror', (e) => errors.push(e.message));
      await page.goto(target);
      return page;
    };
    // Simulates a lost connection: saves fail, nothing reaches the server.
    let offline = false;
    const offlineRoutes = async (page) =>
      page.route('**/api/workspace/{page,save}', (route) =>
        offline && route.request().method() === 'POST'
          ? route.abort('internetdisconnected')
          : route.continue()
      );
    const title = (page) =>
      page.getByRole('textbox', { name: '筆記標題', exact: true });
    const showing = (page, value) =>
      page.waitForFunction(
        (expected) =>
          document.querySelector('[aria-label="筆記標題"]')?.value === expected,
        value
      );
    const stored = (page) =>
      page.getByText('尚未儲存 · 已暫存在此裝置').waitFor();
    const typeBody = async (page, text) => {
      const block = page
        .locator('[data-yoopta-block-id] [data-slate-string]')
        .last();
      const box = await block.boundingBox();
      await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
      await delay(300);
      await page.keyboard.type(text);
    };
    // The stored draft itself, not only the status label, must hold the text.
    const draftHas = async (page, text) => {
      for (let i = 0; i < 80; i++) {
        const found = await page.evaluate(
          (needle) =>
            new Promise((resolve) => {
              const request = indexedDB.open('notes-drafts', 1);
              request.onupgradeneeded = () =>
                request.result.createObjectStore('drafts', { keyPath: 'key' });
              request.onsuccess = () => {
                const all = request.result
                  .transaction('drafts')
                  .objectStore('drafts')
                  .getAll();
                all.onsuccess = () =>
                  resolve(
                    all.result.some(
                      (draft) =>
                        draft.markdown.includes(needle) ||
                        String(draft.form?.title ?? '').includes(needle)
                    )
                  );
              };
            }),
          text
        );
        if (found) return;
        await delay(100);
      }
      throw Error(`Draft never stored: ${text}`);
    };
    const draftCount = (page, pageId, sessions) =>
      page.evaluate(
        ({ id, sessions }) =>
          new Promise((resolve) => {
            const request = indexedDB.open('notes-drafts', 1);
            request.onupgradeneeded = () =>
              request.result.createObjectStore('drafts', { keyPath: 'key' });
            request.onsuccess = () => {
              const all = request.result
                .transaction('drafts')
                .objectStore('drafts')
                .getAll();
              all.onsuccess = () =>
                resolve(
                  all.result.filter(
                    (draft) =>
                      !draft.retained &&
                      (!id || draft.page === id) &&
                      (!sessions || sessions.includes(draft.session))
                  ).length
                );
            };
          }),
        { id: pageId, sessions }
      );

    await launch();
    // 1. Close the tab while offline; the tab that wrote the draft is gone,
    //    so a new tab resumes it on its own (no banner to miss).
    let page = await open(url(note));
    await offlineRoutes(page);
    await showing(page, 'Draft target');
    offline = true;
    await typeBody(page, ' 離線新增的文字');
    await draftHas(page, '離線新增的文字');
    await stored(page);
    await page.close();
    page = await open(url(note));
    await offlineRoutes(page);
    const banner = page.locator('.cms-draft-offer');
    await page
      .locator('[data-yoopta-block-id]')
      .getByText(/離線新增的文字/)
      .first()
      .waitFor();
    assert.equal(await banner.count(), 0);
    // 2. Reloading the same tab restores silently.
    await typeBody(page, '，再補一句');
    await draftHas(page, '離線新增的文字，再補一句');
    await stored(page);
    const predecessorSession = await page.evaluate(() =>
      sessionStorage.getItem('notes-draft-session')
    );
    await page.reload();
    await page.getByText('已還原此分頁未儲存的內容').waitFor();
    await page
      .locator('[data-yoopta-block-id]')
      .getByText(/離線新增的文字，再補一句/)
      .first()
      .waitFor();
    assert.equal(await banner.count(), 0);
    // Back online: the save retires the draft.
    offline = false;
    await typeBody(page, '。');
    for (
      let i = 0;
      !(await read(note.id)).markdown.includes('再補一句。');
      i++
    ) {
      if (i > 80) throw Error('Restored draft was not saved');
      await delay(100);
    }
    await page.getByText('筆記已儲存').waitFor();
    await delay(500);
    const acknowledgedSession = await page.evaluate(() =>
      sessionStorage.getItem('notes-draft-session')
    );
    assert.equal(
      await draftCount(page, note.id, [acknowledgedSession]),
      0,
      'the acknowledged writer retires its own draft'
    );
    if (predecessorSession !== acknowledgedSession)
      assert(
        (await draftCount(page, note.id, [predecessorSession])) > 0,
        'an unproven predecessor namespace is not deleted by the new writer'
      );

    // 3. Browser restart keeps a draft; a server change marks it stale.
    await page.goto(url(other));
    await showing(page, 'Stale target');
    offline = true;
    await typeBody(page, ' 本機版本');
    await draftHas(page, '本機版本');
    await context.close();
    const current = await read(other.id);
    await api('page', {
      path: current.path,
      revision: current.revision,
      frontmatter: { title: 'Stale target', workspaceId: workspace },
      markdown: 'Changed elsewhere.\n',
    });
    await launch();
    page = await open(url(other));
    await offlineRoutes(page);
    offline = false;
    const staleBanner = page.locator('.cms-draft-offer');
    // Both sides rewrote the body: the banner says so and offers no merge.
    await staleBanner.getByText(/兩邊改到同一處/).waitFor();
    assert.equal(
      await staleBanner.getByRole('button', { name: '合併到最新版本' }).count(),
      0,
      'overlapping edits are not offered as a one-click merge'
    );
    await staleBanner.getByRole('button', { name: '比較差異' }).click();
    const compare = page.getByRole('dialog', { name: '比較本機草稿' });
    await compare.getByText('之後伺服器上的修改').waitFor();
    await compare.getByText(/\+ Changed elsewhere\./).waitFor();
    await compare.getByRole('button', { name: '關閉比較' }).click();
    await staleBanner.getByRole('button', { name: '還原草稿' }).click();
    await page
      .locator('[data-yoopta-block-id]')
      .getByText(/本機版本/)
      .first()
      .waitFor();
    // Saving the old base surfaces a conflict instead of overwriting.
    await page.getByRole('button', { name: '重新載入磁碟版本' }).waitFor();
    assert.equal((await read(other.id)).markdown.trim(), 'Changed elsewhere.');

    // 3b. Disjoint edits (server renamed, draft wrote body) merge in one click.
    const mergeTarget = await create('Merge target', 'Merge body.\n');
    await page.goto(url(mergeTarget));
    await showing(page, 'Merge target');
    offline = true;
    await typeBody(page, ' 本機補充');
    await draftHas(page, '本機補充');
    await context.close();
    const before = await read(mergeTarget.id);
    await api('page', {
      path: before.path,
      revision: before.revision,
      frontmatter: { title: 'Merge target renamed', workspaceId: workspace },
      markdown: before.markdown,
    });
    await launch();
    page = await open(url(before));
    await offlineRoutes(page);
    offline = false;
    const mergeBanner = page.locator('.cms-draft-offer');
    await mergeBanner.getByText(/可以直接合併/).waitFor();
    await mergeBanner.getByRole('button', { name: '合併到最新版本' }).click();
    await showing(page, 'Merge target renamed');
    await page
      .locator('[data-yoopta-block-id]')
      .getByText(/本機補充/)
      .first()
      .waitFor();
    await typeBody(page, '。');
    for (let i = 0; ; i++) {
      const saved = await read(mergeTarget.id);
      if (saved.markdown.includes('本機補充。')) {
        assert.equal(saved.title, 'Merge target renamed');
        break;
      }
      if (i > 80) throw Error('Merged draft was not saved');
      await delay(100);
    }
    assert.equal(
      await page.getByRole('button', { name: '重新載入磁碟版本' }).count(),
      0,
      'a merged draft saves without a conflict'
    );

    // 4. An unsaved new note survives closing its tab.
    page = await open(`${origin}/app?workspace=${workspace}`);
    await offlineRoutes(page);
    offline = true;
    await page.getByRole('button', { name: '建立筆記' }).click();
    // A new page starts in its title, and the editor does not take focus back.
    await delay(500);
    assert(
      await page.evaluate(
        () => document.activeElement?.getAttribute('aria-label') === '筆記標題'
      ),
      'new note focuses its title'
    );
    await title(page).fill('離線草稿標題');
    await draftHas(page, '離線草稿標題');
    await stored(page);
    await page.close();
    page = await open(`${origin}/app?workspace=${workspace}`);
    await offlineRoutes(page);
    const unsaved = page.getByRole('region', { name: '未儲存的新筆記' });
    await unsaved.getByText('離線草稿標題').waitFor();
    offline = false;
    await unsaved.getByRole('button', { name: '繼續編輯' }).click();
    await showing(page, '離線草稿標題');
    for (let i = 0; ; i++) {
      const posts = (await api('pages')).posts;
      if (posts.some((p) => p.title === '離線草稿標題')) break;
      if (i > 80) throw Error('Restored new note was not saved');
      await delay(100);
    }
    await page.getByText('筆記已儲存').waitFor();
    await page.goto(`${origin}/app?workspace=${workspace}`);
    await page.getByRole('heading', { name: `Drafts ${name}` }).waitFor();
    await delay(300);
    assert.equal(await unsaved.count(), 0);

    // 5. Two tabs editing one page keep separate drafts.
    offline = true;
    const first = await open(url(note));
    const second = await open(url(note));
    for (const tab of [first, second]) {
      await offlineRoutes(tab);
      await showing(tab, 'Draft target');
    }
    await typeBody(first, ' 分頁一');
    await draftHas(first, '分頁一');
    await typeBody(second, ' 分頁二');
    await draftHas(second, '分頁二');
    const activeSessions = await Promise.all(
      [first, second].map((tab) =>
        tab.evaluate(() => sessionStorage.getItem('notes-draft-session'))
      )
    );
    assert.equal(await draftCount(first, note.id, activeSessions), 2);

    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.deepEqual(
      errors.filter(
        (e) => !/internetdisconnected|NetworkError|Failed to fetch/i.test(e)
      ),
      []
    );
    await context.close();
    browser = null;
    await rm(profile, { recursive: true, force: true });
    console.log(
      `${name}: drafts survive tab close, reload and browser restart, stale drafts conflict instead of overwriting, unsaved new notes reopen, saves retire drafts and tabs stay separate.`
    );
  }
} catch (error) {
  const page = browser?.pages?.().at(-1);
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/drafts-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
