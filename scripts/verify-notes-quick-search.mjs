import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-quick-search-'))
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
  const long = Array.from(
    { length: 60 },
    (_, i) => `Filler paragraph ${i + 1} about unrelated things.`
  ).join('\n\n');

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `Search ${name}` }))
      .workspace.id;
    const other = (await api('workspaces', { name: `Elsewhere ${name}` }))
      .workspace.id;
    const create = async (
      title,
      markdown,
      extra = {},
      workspaceId = workspace
    ) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId, ...extra },
          markdown,
        })
      ).post;
    await create('Rust 筆記', 'Ownership notes.\n');
    const daily = await create(
      'Daily log',
      `${long}\n\n今天測試 tokio runtime 的排程行為。\n\n${long}\n`
    );
    const parent = await create('Parent topic', 'Parent body.\n');
    await create('Child topic', 'Child body.\n', { parentId: parent.id });
    await create('Code sample', '```rust\nfn tokio_main() {}\n```\n');
    await create('Pinned idea', 'Favorite body.\n', { favorite: true });
    await create('Rust elsewhere', 'Other workspace.\n', {}, other);
    const before = (await api('pages')).posts.map((p) => [p.id, p.revision]);

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const dialog = page.getByRole('dialog', { name: '快速搜尋' });
    const input = dialog.getByRole('combobox', { name: '搜尋筆記' });
    const options = dialog.getByRole('option');
    const titles = async () =>
      dialog.locator('[role=option] strong').allTextContents();
    const search = async (text) => {
      await input.fill(text);
      await page.waitForTimeout(50);
    };
    // Page text is ranked on the server after a short pause in typing, so
    // results settle a moment after the titles that match at once.
    const expectTitles = async (expected) => {
      let shown;
      for (let i = 0; i < 60; i++) {
        shown = await titles();
        if (JSON.stringify(shown) === JSON.stringify(expected)) return;
        await page.waitForTimeout(50);
      }
      assert.deepEqual(shown, expected);
    };

    await page.goto(`${origin}/app?workspace=${workspace}`);
    await page.getByRole('heading', { name: `Search ${name}` }).waitFor();
    await page.keyboard.press('ControlOrMeta+k');
    await dialog.waitFor();
    assert(await input.evaluate((el) => el === document.activeElement));
    // Empty query lists favorites.
    await dialog.getByRole('group', { name: '收藏' }).waitFor();
    assert.deepEqual(await titles(), ['Pinned idea']);

    // Title hits rank first; other workspaces only when asked.
    await search('rust');
    await expectTitles(['Rust 筆記']);
    await dialog.getByLabel('包含其他工作區').check();
    // Current workspace wins ties; other workspaces are labelled.
    const scopes = await dialog
      .locator('[role=option] small')
      .allTextContents();
    assert.equal(scopes[0], `Search ${name}`);
    assert(scopes.includes(`Elsewhere ${name}`));
    await dialog.getByLabel('包含其他工作區').uncheck();

    // Fenced code is searched only on request.
    await search('tokio_main');
    await dialog.getByText('找不到符合的筆記').waitFor();
    await dialog.getByLabel('搜尋程式碼區塊').check();
    await expectTitles(['Code sample']);
    await dialog.getByLabel('搜尋程式碼區塊').uncheck();

    // Breadcrumbs tell nested pages apart.
    await search('child');
    assert.equal(
      await options.first().locator('small').textContent(),
      'Parent topic'
    );

    // Body hits show a snippet; Enter opens and reveals the paragraph.
    await search('tokio runtime');
    await expectTitles(['Daily log']);
    assert.equal(await dialog.locator('mark').first().textContent(), 'tokio');
    await page.keyboard.press('ArrowDown');
    assert.equal(await options.first().getAttribute('aria-selected'), 'true');
    await page.keyboard.press('Enter');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === 'Daily log'
    );
    const hit = page.locator('.cms-search-hit');
    await hit.waitFor();
    assert((await hit.textContent()).includes('tokio runtime'));
    const box = await hit.boundingBox();
    assert(box && box.y > 0 && box.y < 900, `hit outside viewport: ${box?.y}`);
    assert(await page.evaluate(() => window.scrollY > 300));
    assert.equal(new URL(page.url()).searchParams.get('path'), daily.path);

    // Recently opened appears first in the empty state; Ctrl/⌘P also opens it.
    await page.keyboard.press('ControlOrMeta+p');
    await dialog.waitFor();
    await dialog.getByRole('group', { name: '最近開啟' }).waitFor();
    assert.equal((await titles())[0], 'Daily log');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });

    // With text selected in the editor, ⌘K is left to the editor (links).
    const paragraph = page
      .locator('[data-yoopta-block-id]')
      .filter({ hasText: 'tokio runtime' });
    await paragraph.click({ clickCount: 3 });
    await page.keyboard.press('ControlOrMeta+k');
    await page.waitForTimeout(300);
    assert.equal(await dialog.count(), 0, 'selection keeps ⌘K for links');
    await page.keyboard.press('Escape');

    // Mobile: header button opens a full-screen switcher.
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole('button', { name: '快速搜尋', exact: true }).click();
    await dialog.waitFor();
    await search('pinned');
    const rect = await dialog.boundingBox();
    assert(rect && rect.width <= 390 && rect.x >= 0);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/quick-search-${name}-390.png`,
    });
    await dialog.getByRole('button', { name: '關閉快速搜尋' }).click();
    await dialog.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: '快速搜尋', exact: true }).click();
    await search('pinned');
    await options.first().click();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Pinned idea'
    );
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.keyboard.press('ControlOrMeta+k');
    await search('tokio runtime');
    await page.screenshot({
      path: `agent-screenshots/quick-search-${name}-1440.png`,
    });
    await page.keyboard.press('Escape');

    // The sidebar search box also finds pages by their text, which the
    // server matches: the page list no longer carries it.
    const sidebarSearch = page.getByRole('textbox', {
      name: 'Search posts',
      exact: true,
    });
    const tree = page.locator('.cms-tree-page');
    await sidebarSearch.fill('tokio runtime');
    await tree.filter({ hasText: 'Daily log' }).waitFor();
    assert.equal(await tree.count(), 1);
    // Text of a page in another workspace stays out of this tree.
    await sidebarSearch.fill('Other workspace');
    await page.waitForTimeout(600);
    assert.equal(await tree.count(), 0, 'sidebar search stays in workspace');
    await sidebarSearch.fill('');
    // Favourites get their own sidebar section, as in Notion.
    await page
      .getByRole('list', { name: '收藏的頁面' })
      .getByRole('button', { name: 'Pinned idea' })
      .waitFor();
    // Filters live behind the 頁面 heading's ⋯; an active one shows as a chip.
    await page.locator('.cms-side-pages-head').hover();
    await page.getByLabel('檢視選項', { exact: true }).click();
    await page
      .getByRole('group', { name: '篩選頁面' })
      .getByRole('button', { name: '收藏' })
      .click();
    await page.keyboard.press('Escape');
    await page.getByRole('group', { name: '篩選頁面' }).waitFor({
      state: 'hidden',
    });
    await page.waitForFunction(
      () => document.querySelectorAll('.cms-tree-page').length === 1
    );
    await page.getByRole('button', { name: '清除篩選：收藏' }).click();
    await page.waitForFunction(
      () => document.querySelectorAll('.cms-tree-page').length > 1
    );
    // The list the app loads leaves page text out.
    const listed = await page.evaluate(
      async () =>
        (await (await fetch('/api/workspace/pages?markdown=0')).json()).posts
    );
    assert(listed.length > 0 && listed.every((p) => !('markdown' in p)));

    const after = new Map(
      (await api('pages')).posts.map((p) => [p.id, p.revision])
    );
    for (const [id, revision] of before)
      assert.equal(after.get(id), revision, `${id} changed by searching`);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: ⌘K/⌘P, favorites/recent, title ranking, workspace scope, code opt-in, breadcrumbs, snippets, reveal-on-open, selection link exception and mobile passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/quick-search-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
