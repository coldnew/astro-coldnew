import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { chmod, mkdir, mkdtemp, realpath, rename, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

// The app lists metadata only (`/api/workspace/pages?markdown=0`), which a
// '**/api/workspace/pages' glob does not match.
const isPageList = (url) => url.pathname === '/api/workspace/pages';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-restore-'))
);
const pages = path.join(root, 'pages');
let server, browser;
const locked = new Set();
const stop = async () => {
  if (!server) return;
  if (server.exitCode === null && server.signalCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    try {
      process.kill(-server.pid, 'SIGTERM');
    } catch {}
    await exited;
  }
  // `rtk proxy` exits first; the Node server in its group may still be
  // finishing a write and holding the workspace lock. Wait for the group.
  for (let attempt = 0; attempt < 100; attempt++) {
    try {
      process.kill(-server.pid, 0);
    } catch {
      return;
    }
    await delay(100);
  }
  throw new Error('notes server did not stop');
};
try {
  await mkdir(pages);
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const start = async () => {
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
  };
  await start();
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
  const create = async (title, parentId) =>
    (
      await api('page', {
        frontmatter: {
          title,
          workspaceId: 'personal',
          ...(parentId ? { parentId } : {}),
          custom: { keep: ['中文', '🙂'] },
        },
        markdown: '<Unknown value="keep" />\n\nPRIVATE RESTORE BODY\n',
      })
    ).post;
  const read = async (id) =>
    (await api(`page?id=${encodeURIComponent(id)}`)).post;
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(10000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('dialog', (dialog) => void dialog.accept());
    const parent = await create(`Restore parent ${engine.name()}`);
    const child = await create(`Restore child ${engine.name()}`, parent.id);
    const grand = await create(`Restore grand ${engine.name()}`, child.id);
    await api('trash', parent);
    // An actual unwritable child directory permits the root write, then fails
    // the next file replacement. No mocked HTTP result or production fixture.
    const faultDirectory = path.join(pages, `locked-${engine.name()}`);
    await mkdir(faultDirectory);
    const childFile = path.join(faultDirectory, 'child.mdx');
    await rename(path.join(pages, child.path), childFile);
    await chmod(faultDirectory, 0o500);
    locked.add(faultDirectory);
    await page.goto(`${origin}/app?workspace=personal&view=trash`);
    await page
      .getByRole('button', {
        name: `還原 ${parent.frontmatter.title}`,
        exact: true,
      })
      .click();
    await page
      .getByRole('alert')
      .filter({ hasText: '已確認還原 1／3 頁' })
      .waitFor()
      .catch(async (error) => {
        throw new Error(
          `${error.message}\n${await page.locator('main').innerText()}\n${JSON.stringify(await api('trash/recovery?workspace=personal'))}`
        );
      });
    const perPage = page.getByRole('list', { name: '逐頁還原結果' });
    await perPage
      .getByText(`${parent.frontmatter.title} · 已確認還原`, { exact: true })
      .waitFor();
    await perPage
      .getByText(`${child.frontmatter.title} · 尚在垃圾桶`, { exact: true })
      .waitFor();
    const confirmedParent = await read(parent.id);
    assert(!confirmedParent.frontmatter.deletedAt);
    assert((await read(child.id)).frontmatter.deletedAt);
    assert((await read(grand.id)).frontmatter.deletedAt);
    const journal = (await api('trash/recovery?workspace=personal')).items.find(
      (item) => item.kind === 'restore'
    );
    assert(journal.canRetry);
    assert.equal(
      journal.pages.filter((item) => item.state === 'restored').length,
      1
    );
    await chmod(faultDirectory, 0o700);
    locked.delete(faultDirectory);
    await stop();
    await start();
    await page.reload();
    const recovery = page.getByRole('region', { name: '待處理回收操作' });
    const entry = recovery
      .locator(':scope > ul > li')
      .filter({ hasText: parent.frontmatter.title });
    await entry
      .getByRole('button', {
        name: `繼續處理 ${parent.frontmatter.title}`,
        exact: true,
      })
      .waitFor();
    assert(
      (await read(child.id)).frontmatter.deletedAt,
      'reload must not resume automatically'
    );
    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    assert(
      await recovery.evaluate((element) => {
        const bounds = element.getBoundingClientRect();
        const content = document
          .querySelector('.cms-trash')
          .getBoundingClientRect();
        return (
          bounds.left >= 16 &&
          bounds.right <= innerWidth - 16 &&
          Math.abs(bounds.left - content.left) < 1
        );
      }),
      'recovery panel follows the trash content column'
    );
    const resume = entry.getByRole('button', {
      name: `繼續處理 ${parent.frontmatter.title}`,
      exact: true,
    });
    assert(
      await resume.evaluate((element) => {
        const style = getComputedStyle(element);
        return (
          element.getBoundingClientRect().height >= 44 &&
          style.fontFamily ===
            getComputedStyle(element.closest('section')).fontFamily &&
          style.borderRadius === '6px'
        );
      }),
      'themed controls with touch targets'
    );
    await entry.locator('summary').focus();
    await page.keyboard.press('Tab');
    assert(
      await resume.evaluate(
        (element) =>
          document.activeElement === element &&
          getComputedStyle(element).outlineStyle === 'solid' &&
          getComputedStyle(element).outlineWidth === '2px'
      ),
      'visible keyboard focus'
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/trash-restore-${engine.name()}-390.png`,
      fullPage: true,
    });
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains('dark')
    );
    await page.mouse.move(0, 0);
    assert(
      await resume.evaluate(
        (element) =>
          getComputedStyle(element).backgroundColor ===
          getComputedStyle(document.body).backgroundColor
      ),
      'dark theme control surface'
    );
    await page.screenshot({
      path: `agent-screenshots/trash-restore-${engine.name()}-390-dark.png`,
      fullPage: true,
    });
    await page.emulateMedia({ colorScheme: 'light' });
    await page.waitForFunction(
      () => !document.documentElement.classList.contains('dark')
    );
    await entry
      .getByRole('button', {
        name: `繼續處理 ${parent.frontmatter.title}`,
        exact: true,
      })
      .click();
    await entry.waitFor({ state: 'detached' });
    assert.equal(
      (await read(parent.id)).revision,
      confirmedParent.revision,
      'do not rewrite completed root'
    );
    for (const note of [child, grand]) {
      const actual = await read(note.id);
      assert(!actual.frontmatter.deletedAt);
      assert.equal(actual.frontmatter.published, false);
      assert.equal(actual.markdown, note.markdown);
      assert.deepEqual(actual.frontmatter.custom, note.frontmatter.custom);
    }
    assert.equal((await read(child.id)).frontmatter.parentId, parent.id);
    assert.equal((await read(grand.id)).frontmatter.parentId, child.id);

    // A slow restore is single-flight, and its acknowledgement must not load
    // the old page's metadata into a different document opened in the meantime.
    const slowNote = await create(`Slow restore ${engine.name()}`);
    const nextNote = await create(`Next document ${engine.name()}`);
    await page.setViewportSize({ width: 1280, height: 900 });
    await api('trash', slowNote);
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(slowNote.path)}`
    );
    const banner = page.locator('.cms-trash-banner');
    await banner.waitFor();
    let releaseRestore;
    const restoreGate = new Promise((resolve) => {
      releaseRestore = resolve;
    });
    let restoreWrites = 0;
    const delayRestore = async (route) => {
      restoreWrites++;
      await restoreGate;
      const response = await route.fetch();
      await route.fulfill({ response });
    };
    await page.route('**/api/workspace/restore', delayRestore);
    await banner.getByRole('button', { name: '還原', exact: true }).click();
    await banner
      .getByRole('button', { name: '正在還原…', exact: true })
      .waitFor();
    assert(
      await banner
        .getByRole('button', { name: '正在還原…', exact: true })
        .isDisabled()
    );
    assert(
      await banner
        .getByRole('button', { name: '永久刪除', exact: true })
        .isDisabled()
    );
    await page
      .getByRole('navigation', { name: '筆記頁面' })
      .getByRole('button', { name: nextNote.frontmatter.title, exact: true })
      .click();
    await page.waitForFunction(
      (title) =>
        document.querySelector('[aria-label="筆記標題"]')?.value === title,
      nextNote.frontmatter.title
    );
    const refreshed = page.waitForResponse(
      (response) =>
        // The app lists metadata only (`?markdown=0`).
        new URL(response.url()).pathname === '/api/workspace/pages' &&
        response.status() === 200
    );
    releaseRestore();
    await refreshed;
    await page.getByRole('status').filter({ hasText: '已還原' }).waitFor();
    assert.equal(
      await page
        .getByRole('textbox', { name: '筆記標題', exact: true })
        .inputValue(),
      nextNote.frontmatter.title
    );
    assert.equal(restoreWrites, 1);
    assert.equal((await read(nextNote.id)).revision, nextNote.revision);
    await page.unroute('**/api/workspace/restore', delayRestore);
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(slowNote.path)}`
    );
    await page.waitForFunction(() => {
      const title = document.querySelector('[aria-label="筆記標題"]');
      return title && !title.readOnly;
    });
    assert.equal(await page.locator('.cms-trash-banner').count(), 0);

    // Success followed by a failed list refresh must not be called a failed
    // restoration or invite a blind second write.
    const refreshNote = await create(`Refresh failure ${engine.name()}`);
    await api('trash', refreshNote);
    await page.goto(`${origin}/app?workspace=personal&view=trash`);
    await page
      .getByRole('button', {
        name: `還原 ${refreshNote.frontmatter.title}`,
        exact: true,
      })
      .waitFor();
    const rejectList = (route) =>
      route.fulfill({
        status: 503,
        contentType: 'application/json',
        body: JSON.stringify({ error: 'Fixture list unavailable' }),
      });
    await page.route(isPageList, rejectList);
    await page
      .getByRole('button', {
        name: `還原 ${refreshNote.frontmatter.title}`,
        exact: true,
      })
      .click();
    await page
      .getByRole('status')
      .filter({ hasText: '還原結果已回覆，但清單更新失敗' })
      .waitFor();
    assert(!(await read(refreshNote.id)).frontmatter.deletedAt);
    await page.unroute(isPageList, rejectList);
    await page.reload();

    // A lost acknowledgement uses the real 30s browser timer. The server has
    // already restored the page; the UI reports uncertainty, never retries it.
    const timeoutNote = await create(
      `Lost restore acknowledgement ${engine.name()}`
    );
    await api('trash', timeoutNote);
    await page.reload();
    let release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    let writes = 0;
    const holdAck = async (route) => {
      writes++;
      const response = await route.fetch();
      await gate;
      await route.fulfill({ response }).catch(() => {});
    };
    await page.route('**/api/workspace/restore', holdAck);
    const started = Date.now();
    await page
      .getByRole('button', {
        name: `還原 ${timeoutNote.frontmatter.title}`,
        exact: true,
      })
      .click();
    await page
      .getByRole('region', { name: '垃圾桶', exact: true })
      .getByRole('alert')
      .filter({ hasText: '完成狀態尚未確認' })
      .waitFor({ timeout: 40000 });
    assert(Date.now() - started >= 29000, 'real timeout');
    assert.equal(writes, 1);
    const restoredTimeout = await read(timeoutNote.id);
    assert(!restoredTimeout.frontmatter.deletedAt);
    release();
    await page.unroute('**/api/workspace/restore', holdAck);
    await page.reload();
    assert.equal(
      await page
        .getByRole('button', {
          name: `還原 ${timeoutNote.frontmatter.title}`,
          exact: true,
        })
        .count(),
      0
    );
    assert.equal(
      (await read(timeoutNote.id)).revision,
      restoredTimeout.revision
    );
    assert.equal(writes, 1);
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: actual partial disk failure, persisted per-page restore after server restart, no automatic retry, 390px, refresh failure and real 30s lost acknowledgement passed.`
    );
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  await stop();
  for (const directory of locked) await chmod(directory, 0o700);
  await rm(root, { recursive: true, force: true });
}
