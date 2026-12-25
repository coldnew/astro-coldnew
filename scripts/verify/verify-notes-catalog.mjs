import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

// The app lists metadata only (`/api/workspace/pages?markdown=0`), which a
// '**/api/workspace/pages' glob does not match.
const isPageList = (url) => url.pathname === '/api/workspace/pages';

/** Who is viewing a page: in memory only, never a write to notes. */
const isPresence = (request) =>
  new URL(request.url()).pathname === '/api/workspace/presence';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-catalog-'))
);
const pages = path.join(root, 'pages');
let server, browser;
try {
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
  let stdout = '',
    stderr = '';
  server.stdout.on('data', (chunk) => {
    stdout += chunk;
  });
  server.stderr.on('data', (chunk) => {
    stderr += chunk;
  });
  for (let attempt = 0; ; attempt++) {
    try {
      if (
        stdout.includes(`Notes server: ${origin} (workspace: ${pages}`) &&
        (await fetch(`${origin}/api/workspace/pages`)).ok
      )
        break;
    } catch {}
    if (attempt > 160 || server.exitCode !== null || server.signalCode !== null)
      throw new Error(stderr);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    const payload = await response.json();
    assert(response.ok, JSON.stringify(payload));
    return payload;
  };
  const note = (
    await api('page', {
      frontmatter: {
        title: 'Catalog fixture',
        workspaceId: 'personal',
        custom: { unknown: null },
      },
      markdown: '<Unknown value="中文🙂" />',
    })
  ).post;
  const empty = (await api('workspaces', { name: 'Empty fixture' })).workspace
    .id;
  const file = path.join(pages, note.path);
  let expected = await readFile(file, 'utf8');
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    page.setDefaultTimeout(15000);
    const errors = [],
      writes = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('request', (request) => {
      if (request.method() !== 'GET' && !isPresence(request))
        writes.push(`${request.method()} ${request.url()}`);
    });
    let failPages = true,
      pageReads = 0,
      release;
    const gate = new Promise((resolve) => {
      release = resolve;
    });
    await page.route(isPageList, async (route) => {
      pageReads++;
      await gate;
      if (failPages)
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Fixture source unavailable' }),
        });
      else await route.continue();
    });
    await page.goto(`${origin}/app?workspace=personal`);
    await page
      .getByRole('status')
      .filter({ hasText: '正在讀取筆記清單' })
      .waitFor();
    const emptyMessage = page.getByText('這個工作區還沒有筆記。', {
      exact: false,
    });
    assert.equal(await emptyMessage.count(), 0);
    release();
    const failure = page.getByRole('complementary', {
      name: '筆記清單讀取失敗',
    });
    await failure.getByText('尚未讀取到筆記清單', { exact: false }).waitFor();
    assert.equal(await emptyMessage.count(), 0);
    const retryBox = await failure
      .getByRole('button', { name: '重新讀取筆記清單' })
      .boundingBox();
    assert(retryBox?.height >= 44, 'retry target must be at least 44px tall');
    const reads = pageReads;
    await delay(700);
    assert.equal(
      pageReads,
      reads,
      'failed catalog must not automatically retry'
    );
    failPages = false;
    await failure.getByRole('button', { name: '重新讀取筆記清單' }).click();
    await failure.waitFor({ state: 'detached' });
    await page
      .locator('.cms-note-row, .cms-home-card')
      .filter({ hasText: 'Catalog fixture' })
      .waitFor();

    // A later filesystem refresh keeps the last catalog instead of claiming empty.
    failPages = true;
    expected += `\n<!-- external ${engine.name()} -->\n`;
    await writeFile(file, expected);
    await failure
      .getByText('目前顯示上次成功讀取的內容', { exact: false })
      .waitFor();
    await page
      .locator('.cms-note-row, .cms-home-card')
      .filter({ hasText: 'Catalog fixture' })
      .waitFor();
    assert.equal(await emptyMessage.count(), 0);
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/catalog-failure-${engine.name()}-390.png`,
      fullPage: true,
    });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    );
    failPages = false;
    await failure.getByRole('button', { name: '重新讀取筆記清單' }).click();
    await failure.waitFor({ state: 'detached' });

    // Workspace metadata is part of the same catalog, including deep-link retry.
    let failRegistry = true;
    await page.route('**/api/workspace/workspaces', async (route) => {
      if (failRegistry)
        await route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Fixture registry unavailable' }),
        });
      else await route.continue();
    });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    await failure.waitFor();
    assert.equal(await emptyMessage.count(), 0);
    failRegistry = false;
    await failure.getByRole('button', { name: '重新讀取筆記清單' }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Catalog fixture'
    );
    await page.goto(`${origin}/app?workspace=${empty}`);
    await emptyMessage.waitFor();
    assert.equal(await failure.count(), 0);
    assert.deepEqual(writes, [], 'catalog recovery must be read-only');
    assert.deepEqual(errors, []);
    assert.equal(await readFile(file, 'utf8'), expected);
    await browser.close();
    browser = null;
    console.log(
      `${engine.name()}: loading and failed catalogs never claim empty, last snapshot retained, explicit read-only retry, metadata failure and deep link retry, actual empty workspace and 390px layout passed.`
    );
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
