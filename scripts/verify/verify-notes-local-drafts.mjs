import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-local-drafts-'))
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
  const origin = `http://127.0.0.1:${port}`;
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
    const source = (
      await api('page', {
        frontmatter: {
          title: `Source ${engine.name()}`,
          custom: { keep: ['中文', '🙂'] },
          customNull: null,
          customEmpty: '',
          workspaceId: 'personal',
        },
        markdown: 'disk source',
        preserveEmptyFields: ['customNull', 'customEmpty'],
      })
    ).post;
    const moved = (
      await api('page', {
        frontmatter: {
          title: `Renamed ${engine.name()}`,
          workspaceId: 'personal',
        },
        markdown: 'renamed disk',
      })
    ).post;
    const replacement = (
      await readFile(path.join(pages, source.path), 'utf8')
    ).replace(source.id, randomUUID());
    await writeFile(path.join(pages, source.path), replacement);
    await rename(
      path.join(pages, moved.path),
      path.join(pages, 'personal', `external-renamed-${engine.name()}.mdx`)
    );
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
      acceptDownloads: true,
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    let posts = 0;
    let confirm = false;
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (
        request.method() === 'POST' &&
        request.url().includes('/api/workspace/') &&
        // Who is viewing a page: in memory only, never a write to notes.
        !request.url().includes('/api/workspace/presence')
      )
        posts++;
    });
    page.on(
      'dialog',
      (dialog) => void (confirm ? dialog.accept() : dialog.dismiss())
    );
    await page.goto(`${origin}/app?workspace=personal`);
    await page.getByRole('button', { name: '本機草稿', exact: true }).waitFor();
    const draft = {
      key: `${source.id}|retained`,
      page: source.id,
      session: 'retained',
      workspaceId: 'personal',
      path: source.path,
      baseRevision: source.revision,
      base: { future: '原始基準' },
      markdown: '<Unknown value={{ keep: "中文🙂" }} />\n\nPRIVATE LOCAL BODY',
      form: {
        title: '遺失來源草稿',
        custom: { keep: true },
        customNull: null,
        customEmpty: '',
      },
      updatedAt: '2026-11-09T00:00:00.000Z',
      version: 'reviewed',
      retained: true,
      pendingSave: { version: 99, opaque: 'keep original request' },
      mergeDraft: { version: 99, opaque: 'keep proposal' },
      recoveryCopy: { version: 99, opaque: 'keep copy' },
    };
    const records = [
      draft,
      {
        ...draft,
        key: `${source.id}|other-session`,
        session: 'other-session',
        form: { title: '另一分頁版本' },
        pendingSave: undefined,
        mergeDraft: undefined,
      },
      {
        ...draft,
        key: `${moved.id}|renamed`,
        page: moved.id,
        path: moved.path,
        baseRevision: moved.revision,
        session: 'renamed',
        form: { title: '改名來源草稿' },
      },
      {
        ...draft,
        key: 'new:note|new-session',
        page: 'new:note',
        path: '',
        baseRevision: undefined,
        session: 'new-session',
        form: { title: '未存新筆記' },
      },
      {
        ...draft,
        key: 'other|blog-session',
        page: 'other',
        workspaceId: 'blog',
        session: 'blog-session',
        form: { title: '其他工作區草稿' },
      },
    ];
    const transact = async (operation, value) =>
      page.evaluate(
        async ({ operation, value }) => {
          const db = await new Promise((resolve, reject) => {
            const request = indexedDB.open('notes-drafts', 1);
            request.onupgradeneeded = () =>
              request.result.createObjectStore('drafts', { keyPath: 'key' });
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
          try {
            return await new Promise((resolve, reject) => {
              const transaction = db.transaction(
                'drafts',
                operation === 'put' ? 'readwrite' : 'readonly'
              );
              const store = transaction.objectStore('drafts');
              let request;
              if (operation === 'put')
                for (const record of value) request = store.put(record);
              else request = store.getAll();
              transaction.oncomplete = () =>
                resolve(operation === 'put' ? undefined : request.result);
              transaction.onerror = () => reject(transaction.error);
            });
          } finally {
            db.close();
          }
        },
        { operation, value }
      );
    await transact('put', records);
    await page.goto(
      `${origin}/app?workspace=personal&path=personal%2Fmissing-file.mdx`
    );
    const entry = page.getByRole('button', { name: '本機草稿', exact: true });
    await entry.click();
    const dialog = page.getByRole('dialog', { name: '本機草稿', exact: true });
    const list = dialog.getByRole('navigation', { name: '本機草稿版本' });
    await list.getByRole('button').filter({ hasText: '遺失來源草稿' }).click();
    await dialog
      .getByText('原路徑現在屬於另一個頁面 ID', { exact: false })
      .waitFor();
    assert.equal(
      await dialog.getByRole('region', { name: '草稿 MDX 原始碼' }).innerText(),
      draft.markdown
    );
    assert.equal(await list.getByRole('button').count(), 4);
    assert.equal(
      await list.getByText('其他工作區草稿', { exact: true }).count(),
      0
    );
    const downloaded = page.waitForEvent('download');
    await dialog.getByRole('button', { name: '下載完整草稿備份' }).click();
    const backup = JSON.parse(
      await readFile(await (await downloaded).path(), 'utf8')
    );
    assert.deepEqual(
      backup.draft,
      draft,
      'opaque metadata and pending requests are exported unchanged'
    );

    // Deletion compares the entire reviewed snapshot, not only key/time.
    const newer = {
      ...draft,
      markdown: 'Newer source must remain',
      version: 'newer',
    };
    await transact('put', [newer]);
    confirm = true;
    await dialog.getByRole('button', { name: '移除此份本機草稿' }).click();
    await dialog
      .getByRole('alert')
      .filter({ hasText: '未刪除較新的內容' })
      .waitFor();
    assert.deepEqual(
      (await transact('list')).find((record) => record.key === draft.key),
      newer
    );
    await dialog.getByRole('button', { name: '重新讀取草稿' }).click();
    await dialog.getByText('清單中的版本已變更', { exact: false }).waitFor();
    assert(
      await dialog
        .getByRole('button', { name: '移除此份本機草稿' })
        .isDisabled()
    );
    await list.getByRole('button').filter({ hasText: '遺失來源草稿' }).click();
    confirm = false;
    await dialog.getByRole('button', { name: '移除此份本機草稿' }).click();
    assert.equal((await transact('list')).length, 5);
    confirm = true;
    await dialog.getByRole('button', { name: '移除此份本機草稿' }).click();
    await dialog
      .getByRole('status')
      .filter({ hasText: '已移除選定的本機草稿' })
      .waitFor();
    assert.equal((await transact('list')).length, 4);
    assert(
      (await transact('list')).some(
        (record) => record.session === 'other-session'
      )
    );
    await dialog
      .getByRole('combobox', { name: '草稿所屬工作區' })
      .selectOption('*');
    await list
      .getByRole('button')
      .filter({ hasText: '其他工作區草稿' })
      .click();
    await dialog
      .getByRole('combobox', { name: '草稿所屬工作區' })
      .selectOption('personal');
    assert.equal(
      await dialog.getByRole('region', { name: '草稿 MDX 原始碼' }).count(),
      0
    );
    await list.getByRole('button').filter({ hasText: '改名來源草稿' }).click();
    await dialog
      .getByText('來源位置已變更', { exact: false })
      .first()
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await dialog.evaluate(
        (element) =>
          element.getBoundingClientRect().width <= innerWidth &&
          element.getBoundingClientRect().height <= innerHeight
      )
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains('dark')
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/local-drafts-${engine.name()}-390-dark.png`,
      fullPage: true,
    });
    await dialog.getByRole('button', { name: '關閉本機草稿' }).focus();
    await page.keyboard.press('Shift+Tab');
    assert(
      await dialog.evaluate((element) =>
        element.contains(document.activeElement)
      ),
      'native modal focus stays inside'
    );
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    assert(
      await page
        .locator('.cms-sidebar-toggle')
        .evaluate((element) => document.activeElement === element),
      'focus returns to visible navigation when the original entry becomes hidden on mobile'
    );
    assert.equal(
      await readFile(path.join(pages, source.path), 'utf8'),
      replacement
    );
    assert.equal(
      posts,
      0,
      'preview, backup and local discard never POST to server'
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: missing source entry, identity-based renamed/replaced source labels, all sessions, opaque JSON download, stale deletion CAS, cancellation, workspace scope, native modal keyboard and 390px dark layout passed with zero POST.`
    );

    // Explicit recovery never replays the old source write, even with unknown
    // pending/merge formats. A private copy has its own immutable request.
    await page.setViewportSize({ width: 1280, height: 900 });
    const recoverable = {
      ...draft,
      key: `${source.id}|recover-source`,
      session: 'recover-source',
      form: { title: 'Recoverable local', workspaceId: 'personal' },
      base: {
        revision: source.revision,
        markdown: source.markdown,
        frontmatter: source.frontmatter,
      },
      recoveryCopy: undefined,
    };
    await transact('put', [recoverable]);
    await page.goto(`${origin}/app?workspace=personal`);
    await entry.click();
    await list
      .getByRole('button')
      .filter({ hasText: 'Recoverable local' })
      .filter({ hasText: 'recover-source' })
      .click();
    confirm = true;
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    const recovery = page.getByRole('region', { name: '本機草稿復原模式' });
    await recovery
      .getByText('來源檔案不存在，不會重建舊路徑。', { exact: true })
      .waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    assert(
      await recovery
        .getByRole('button', { name: '另存為私人筆記', exact: true })
        .evaluate((element) => element.getBoundingClientRect().height >= 44)
    );
    await page.screenshot({
      path: `agent-screenshots/orphan-recovery-${engine.name()}-390-dark.png`,
      fullPage: true,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    const sourceEditor = page.getByLabel('MDX 原始碼', { exact: true });
    assert((await sourceEditor.innerText()).includes('PRIVATE LOCAL BODY'));
    await page.keyboard.press('ControlOrMeta+s');
    await delay(1100);
    assert.equal(
      posts,
      0,
      'restoring and Cmd/Ctrl+S cannot write the missing source'
    );
    const copyRequests = [];
    const beforeCopyIds = new Set(
      (await api('pages')).posts.map((post) => post.id)
    );
    const loseCopyAck = async (route) => {
      copyRequests.push(route.request().postDataJSON());
      await route.fetch();
      await route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Lost copy acknowledgement' }),
      });
    };
    await page.route('**/api/workspace/save', loseCopyAck);
    await recovery
      .getByRole('button', { name: '另存為私人筆記', exact: true })
      .click();
    await recovery
      .getByRole('status')
      .filter({ hasText: '另存尚未完成確認' })
      .waitFor();
    const newerBody = `${recoverable.markdown}\n\nAfter lost acknowledgement`;
    await sourceEditor.fill(newerBody);
    let session = await page.evaluate(() =>
      sessionStorage.getItem('notes-draft-session')
    );
    let ownKey = `${source.id}|${session}`;
    const waitDraft = async (condition) => {
      const deadline = Date.now() + 10000;
      while (Date.now() < deadline) {
        const current = (await transact('list')).find(
          (record) => record.key === ownKey
        );
        if (current && condition(current)) return current;
        await delay(50);
      }
      throw new Error('Current recovery draft was not persisted');
    };
    const beforeReload = await waitDraft(
      (record) =>
        record.markdown === newerBody &&
        record.recoveryCopy?.pending?.requestId === copyRequests[0].requestId
    );
    assert.equal(beforeReload.path, source.path);
    assert.equal(beforeReload.baseRevision, source.revision);
    assert.deepEqual(beforeReload.pendingSave, recoverable.pendingSave);
    assert.deepEqual(beforeReload.mergeDraft, recoverable.mergeDraft);
    await page.reload();
    await dialog.waitFor();
    session = await page.evaluate(() =>
      sessionStorage.getItem('notes-draft-session')
    );
    ownKey = `${source.id}|${session}`;
    assert(
      (
        await dialog
          .getByRole('region', { name: '草稿 MDX 原始碼' })
          .innerText()
      ).includes('After lost acknowledgement')
    );
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await recovery.waitFor();
    await page.unroute('**/api/workspace/save', loseCopyAck);
    const captureRetry = async (route) => {
      copyRequests.push(route.request().postDataJSON());
      await route.continue();
    };
    await page.route('**/api/workspace/save', captureRetry);
    await recovery
      .getByRole('button', { name: '重試同一筆私人另存', exact: true })
      .click();
    await recovery
      .getByRole('status')
      .filter({ hasText: '已確認另存送出時的內容' })
      .waitFor();
    assert.equal(copyRequests.length, 2);
    assert.deepEqual(
      copyRequests[1],
      copyRequests[0],
      'same UUID and immutable copy input after reload'
    );
    const currentRecord = await waitDraft(
      (record) => record.recoveryCopy?.confirmed
    );
    const copy = (
      await api(
        `page?id=${encodeURIComponent(currentRecord.recoveryCopy.confirmed.id)}`
      )
    ).post;
    assert.equal(copy.markdown, recoverable.markdown);
    assert.equal(copy.frontmatter.published, false);
    assert.deepEqual(copy.frontmatter.custom, source.frontmatter.custom);
    assert.equal(copy.frontmatter.customNull, null);
    assert.equal(copy.frontmatter.customEmpty, '');
    assert(
      (await sourceEditor.innerText()).includes('After lost acknowledgement')
    );
    assert.equal(
      await readFile(path.join(pages, source.path), 'utf8'),
      replacement
    );
    const copies = (await api('pages')).posts.filter(
      (post) => !beforeCopyIds.has(post.id)
    );
    assert.equal(copies.length, 1);
    assert.equal(copies[0].id, copy.id);
    await page.unroute('**/api/workspace/save', captureRetry);
    await recovery
      .getByRole('button', { name: '開啟私人復原筆記', exact: true })
      .click();
    await recovery.waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).searchParams.get('path'), copy.path);
    assert(
      (await transact('list')).some(
        (record) => record.key === ownKey && record.markdown === newerBody
      ),
      'opening the copy keeps newer orphan edits'
    );

    // Recovery is a distinct history entry. Returning requires explicit local
    // review and must preserve the forward entry and immutable copy request.
    const beforeHistoryPosts = posts;
    await page.goBack();
    await dialog.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('draft'), ownKey);
    assert(
      (
        await dialog
          .getByRole('region', { name: '草稿 MDX 原始碼' })
          .innerText()
      ).includes('After lost acknowledgement')
    );
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await recovery.waitFor();
    assert(
      (await sourceEditor.innerText()).includes('After lost acknowledgement')
    );
    await page.keyboard.press('ControlOrMeta+s');
    await delay(1100);
    assert.equal(posts, beforeHistoryPosts);
    confirm = false;
    await page.goForward();
    await recovery.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('draft'), ownKey);
    assert(
      (await sourceEditor.innerText()).includes('After lost acknowledgement')
    );
    assert.equal(posts, beforeHistoryPosts);
    // Refusing navigation intentionally creates a new current entry, so open
    // the confirmed copy again before exercising both traversal directions.
    confirm = true;
    await recovery
      .getByRole('button', { name: '開啟私人復原筆記', exact: true })
      .click();
    await recovery.waitFor({ state: 'detached' });
    await page.goBack();
    await dialog.waitFor();
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await recovery.waitFor();
    await page.goForward();
    await recovery.waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).searchParams.get('path'), copy.path);
    assert.equal(new URL(page.url()).searchParams.get('draft'), null);
    assert.equal(posts, beforeHistoryPosts);

    // A browser traversal while the review is open closes it and never
    // leaves a stale modal/action on top of the newly selected note.
    await page.goBack();
    await dialog.waitFor();
    await page.goForward();
    await dialog.waitFor({ state: 'detached' });
    assert.equal(new URL(page.url()).searchParams.get('path'), copy.path);
    assert.equal(posts, beforeHistoryPosts);

    // Missing baselines cannot inherit the live revision and blindly autosave.
    const unbased = {
      ...recoverable,
      page: moved.id,
      key: `${moved.id}|unbased`,
      session: 'unbased',
      path: moved.path,
      base: undefined,
      baseRevision: undefined,
      pendingSave: undefined,
      mergeDraft: undefined,
      recoveryCopy: undefined,
      form: { title: 'Unbased legacy', workspaceId: 'personal' },
      markdown: 'Legacy local draft must remain',
    };
    await transact('put', [unbased]);
    await page.goto(`${origin}/app?workspace=personal`);
    await entry.click();
    await list
      .getByRole('button')
      .filter({ hasText: 'Unbased legacy' })
      .click();
    const beforeUnbasedPosts = posts;
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await recovery
      .getByText('草稿缺少原始版本基準', { exact: false })
      .waitFor();
    assert.equal(
      new URL(page.url()).searchParams.get('path'),
      `personal/external-renamed-${engine.name()}.mdx`
    );
    await page.keyboard.press('ControlOrMeta+s');
    await delay(1100);
    assert.equal(posts, beforeUnbasedPosts);
    const unbasedOwn = (await transact('list')).find(
      (record) => record.key === `${moved.id}|${session}`
    );
    assert.equal(unbasedOwn.baseRevision, undefined);
    assert.equal(
      (await api(`page?id=${moved.id}`)).post.revision,
      moved.revision
    );

    // An unbased recovery URL includes its former source path as context.
    // Reload must review the draft first, never open that path as a note.
    assert(new URL(page.url()).searchParams.get('draft'));
    let reloadPathReads = 0;
    const countPathRead = (request) => {
      const url = new URL(request.url());
      if (
        url.pathname === '/api/workspace/page' &&
        url.searchParams.has('path')
      )
        reloadPathReads++;
    };
    page.on('request', countPathRead);
    await page.reload();
    await dialog.waitFor();
    await dialog.getByRole('region', { name: '草稿 MDX 原始碼' }).waitFor();
    assert.equal(reloadPathReads, 0);
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await recovery
      .getByText('草稿缺少原始版本基準', { exact: false })
      .waitFor();
    page.off('request', countPathRead);
    assert.equal(posts, beforeUnbasedPosts);

    // Read errors preserve the current editor; closing a delayed read cannot
    // navigate later into the missing-source recovery mode.
    await entry.click();
    await list
      .getByRole('button')
      .filter({ hasText: 'Recoverable local' })
      .filter({ hasText: 'recover-source' })
      .click();
    const rejectRead = (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Source read unavailable' }),
      });
    await page.route('**/api/workspace/page?id=*', rejectRead);
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog
      .getByRole('alert')
      .filter({ hasText: 'Source read unavailable' })
      .waitFor();
    await page.unroute('**/api/workspace/page?id=*', rejectRead);
    const incompleteRead = (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ post: { id: source.id, markdown: 123 } }),
      });
    await page.route('**/api/workspace/page?id=*', incompleteRead);
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog
      .getByRole('alert')
      .filter({ hasText: '來源資料不完整' })
      .waitFor();
    await page.unroute('**/api/workspace/page?id=*', incompleteRead);
    // Another tab can replace the selected record while its ID read is in
    // flight. Recheck the complete snapshot after the response, even when
    // timestamp and key are unchanged, before changing the current editor.
    let releaseRace;
    const raceGate = new Promise((resolve) => {
      releaseRace = resolve;
    });
    let startRace;
    const raceStarted = new Promise((resolve) => {
      startRace = resolve;
    });
    const holdRace = async (route) => {
      startRace();
      await raceGate;
      await route.fulfill({
        status: 404,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Document not found' }),
      });
    };
    await page.route('**/api/workspace/page?id=*', holdRace);
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await raceStarted;
    const competingDraft = {
      ...recoverable,
      markdown:
        'Concurrent tab body must not be replaced by the reviewed snapshot',
      pendingSave: { version: 99, opaque: 'new concurrent request' },
    };
    await transact('put', [competingDraft]);
    releaseRace();
    await dialog
      .getByRole('alert')
      .filter({ hasText: '選定草稿已變更或移除' })
      .waitFor();
    assert((await sourceEditor.innerText()).includes(unbased.markdown));
    assert.deepEqual(
      (await transact('list')).find((record) => record.key === recoverable.key),
      competingDraft,
      'post-read snapshot check preserves the competing full record'
    );
    assert.equal(posts, beforeUnbasedPosts);
    await page.unroute('**/api/workspace/page?id=*', holdRace);
    // Restore the reviewed fixture to exercise cancellation independently.
    await transact('put', [recoverable]);
    let releaseRead;
    const gate = new Promise((resolve) => {
      releaseRead = resolve;
    });
    let readStarted;
    const started = new Promise((resolve) => {
      readStarted = resolve;
    });
    const holdRead = async (route) => {
      readStarted();
      await gate;
      await route
        .fulfill({
          status: 404,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Document not found' }),
        })
        .catch(() => {});
    };
    await page.route('**/api/workspace/page?id=*', holdRead);
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await started;
    await dialog
      .getByRole('button', { name: '關閉本機草稿', exact: true })
      .click();
    releaseRead();
    await page.unroute('**/api/workspace/page?id=*', holdRead);
    await delay(150);
    assert((await sourceEditor.innerText()).includes(unbased.markdown));
    await recovery
      .getByText('草稿缺少原始版本基準', { exact: false })
      .waitFor();
    assert.equal(posts, beforeUnbasedPosts);
    assert.deepEqual(errors, []);
    for (const kind of ['moved', 'trash']) {
      const original = (
        await api('page', {
          frontmatter: {
            title: `Guard ${kind} ${engine.name()}`,
            workspaceId: 'personal',
          },
          markdown: 'Original guarded source',
        })
      ).post;
      const latest =
        kind === 'trash'
          ? (await api('trash', original)).post
          : (
              await api('transfer', {
                path: original.path,
                revision: original.revision,
                workspaceId: 'blog',
              })
            ).post;
      const guarded = {
        ...recoverable,
        key: `${original.id}|guard-${kind}`,
        page: original.id,
        session: `guard-${kind}`,
        path: original.path,
        baseRevision: original.revision,
        base: {
          revision: original.revision,
          markdown: original.markdown,
          frontmatter: original.frontmatter,
        },
        form: { title: `Guarded ${kind}`, workspaceId: 'personal' },
        pendingSave: undefined,
        mergeDraft: undefined,
        markdown: 'Local guarded content',
      };
      await transact('put', [guarded]);
      await page.goto(`${origin}/app?workspace=personal`);
      await entry.click();
      await list
        .getByRole('button')
        .filter({ hasText: `Guarded ${kind}` })
        .click();
      const before = posts;
      await dialog
        .getByRole('button', { name: '載入這份草稿', exact: true })
        .click();
      await dialog.waitFor({ state: 'detached' });
      await recovery
        .getByText(
          kind === 'trash'
            ? '來源在垃圾桶，不會自動還原或覆寫。'
            : '來源已移到其他工作區，不會將草稿寫到新位置。',
          { exact: true }
        )
        .waitFor();
      await page.keyboard.press('ControlOrMeta+s');
      await delay(1000);
      assert.equal(posts, before);
      assert.equal(
        (await api(`page?id=${original.id}`)).post.revision,
        latest.revision
      );
    }

    // A valid baseline can resume the same ID after an external rename. Normal
    // saving is restored only for that explicitly selected, based version.
    const based = {
      ...unbased,
      key: `${moved.id}|based`,
      session: 'based',
      baseRevision: moved.revision,
      base: {
        revision: moved.revision,
        markdown: moved.markdown,
        frontmatter: moved.frontmatter,
      },
      form: { title: moved.frontmatter.title, workspaceId: 'personal' },
      markdown: 'Based draft saved to the same identity after rename',
    };
    await transact('put', [based]);
    await page.goto(`${origin}/app?workspace=personal`);
    await entry.click();
    await list
      .getByRole('button')
      .filter({ hasText: moved.frontmatter.title })
      .filter({ hasText: 'based' })
      .click();
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    const saveDeadline = Date.now() + 10000;
    let saved;
    while (Date.now() < saveDeadline) {
      saved = (await api(`page?id=${moved.id}`)).post;
      if (saved.markdown === based.markdown) break;
      await delay(100);
    }
    assert.equal(saved.markdown, based.markdown);
    assert.equal(saved.id, moved.id);
    assert(
      (await transact('list')).some(
        (record) =>
          record.key === based.key && record.markdown === based.markdown
      ),
      'retained source record remains'
    );
    const stale = {
      ...based,
      key: `${moved.id}|stale`,
      session: 'stale',
      form: { title: 'Known stale baseline', workspaceId: 'personal' },
      markdown: 'Do not overwrite current disk',
    };
    await transact('put', [stale]);
    await page.goto(`${origin}/app?workspace=personal`);
    await entry.click();
    await list
      .getByRole('button')
      .filter({ hasText: 'Known stale baseline' })
      .click();
    const beforeStale = posts;
    await dialog
      .getByRole('button', { name: '載入這份草稿', exact: true })
      .click();
    await dialog.waitFor({ state: 'detached' });
    await page
      .locator('.cms-error')
      .getByRole('button', { name: '比較版本', exact: true })
      .waitFor();
    await delay(1100);
    assert.equal(posts, beforeStale);
    assert.equal(
      (await api(`page?id=${moved.id}`)).post.revision,
      saved.revision
    );
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: explicit missing-source recovery, original opaque requests retained, no old-path write, lost private-copy acknowledgement with newer edits and reload reuses one immutable request, unknown/null metadata, renamed unbased source guarded, 503 and aborted reads preserve the editor passed.`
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
