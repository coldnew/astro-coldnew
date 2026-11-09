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
          workspaceId: 'personal',
        },
        markdown: 'disk source',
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
    browser = await engine.launch();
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
        request.url().includes('/api/workspace/')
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
