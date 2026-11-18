import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { installTrashConfirmation } from './helpers/trash-confirmation.mjs';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-library-'))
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
    const home = (await api('workspaces', { name: `Lib ${name}` })).workspace
      .id;
    const other = (await api('workspaces', { name: `Lib other ${name}` }))
      .workspace.id;
    const create = async (title, workspaceId, extra = {}) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId, ...extra },
          markdown: `${title} body.\n`,
        })
      ).post;
    const alpha = await create(`Alpha ${name}`, home, {
      favorite: true,
      tags: ['rust'],
    });
    const beta = await create(`Beta ${name}`, home);
    const gamma = await create(`Gamma ${name}`, other, { tags: ['rust'] });
    const pub = await create(`Public ${name}`, 'blog');
    await api('publish', {
      path: pub.path,
      revision: pub.revision,
      settings: { slug: `public-${name}` },
    });
    const detail = async (post) =>
      (
        await api(
          `page?path=${encodeURIComponent((await api('pages')).posts.find((p) => p.id === post.id).path)}`
        )
      ).post;
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        if (await check()) return;
        if (i > 80) throw Error(`${label} not observed`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    let confirmNext = true;
    await installTrashConfirmation(page, () => {
      const accepted = confirmNext;
      confirmNext = true;
      return accepted;
    });
    page.on('dialog', (dialog) => {
      if (confirmNext) void dialog.accept();
      else {
        confirmNext = true;
        void dialog.dismiss();
      }
    });
    await page.goto(`${origin}/app?workspace=${home}`);
    await page.getByRole('button', { name: '頁面庫', exact: true }).click();
    const library = page.getByRole('region', { name: '頁面庫' });
    await library.waitFor();
    assert.equal(new URL(page.url()).searchParams.get('view'), 'library');
    const titles = () =>
      library.locator('.cms-library-title span:last-child').allTextContents();
    const tab = (label) =>
      library.getByRole('tab', { name: label, exact: true }).click();
    const search = library.getByRole('searchbox', { name: '以標題搜尋頁面' });
    await search.fill(name);

    // All workspaces in one place; open a page, Back returns to the Library.
    await until(async () => (await titles()).length === 4, 'all pages');
    await library
      .getByRole('button', { name: `Beta ${name}`, exact: true })
      .click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Beta ${name}`
    );
    await page.goBack();
    await library.waitFor();
    await library
      .getByRole('button', { name: `Gamma ${name}`, exact: true })
      .click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Gamma ${name}`
    );
    await page.goBack();
    await library.waitFor();
    await search.fill(name);

    // Tabs.
    await tab('最近');
    assert.deepEqual(await titles(), [`Gamma ${name}`, `Beta ${name}`]);
    await tab('收藏');
    assert.deepEqual(await titles(), [`Alpha ${name}`]);
    await tab('已發布');
    assert.deepEqual(await titles(), [`Public ${name}`]);
    await tab('私人');
    assert(!(await titles()).includes(`Public ${name}`));
    await tab('全部');

    // Filters and search.
    await library
      .getByRole('combobox', { name: '工作區篩選' })
      .selectOption(other);
    assert.deepEqual(await titles(), [`Gamma ${name}`]);
    await library
      .getByRole('combobox', { name: '工作區篩選' })
      .selectOption('');
    await library
      .getByRole('combobox', { name: '標籤篩選' })
      .selectOption('rust');
    assert.deepEqual(
      (await titles()).sort(),
      [`Alpha ${name}`, `Gamma ${name}`].sort()
    );
    await library.getByRole('combobox', { name: '標籤篩選' }).selectOption('');
    await search.fill(`Bet ${name}`.replace(' ', 'a '));
    assert.deepEqual(await titles(), [`Beta ${name}`]);
    await search.fill(name);

    // Columns.
    await library.getByRole('button', { name: '欄位' }).click();
    await library.getByRole('checkbox', { name: '標籤' }).check();
    await library.getByRole('columnheader', { name: '標籤' }).waitFor();

    // Bulk actions write each page's MDX frontmatter.
    await library.getByRole('checkbox', { name: `選取 Beta ${name}` }).check();
    await library.getByRole('checkbox', { name: `選取 Gamma ${name}` }).check();
    const bulk = library.getByRole('toolbar', { name: '已選取頁面的動作' });
    await bulk.getByRole('button', { name: '加入收藏' }).click();
    await until(
      async () =>
        (await detail(beta)).frontmatter.favorite === true &&
        (await detail(gamma)).frontmatter.favorite === true,
      'favorite'
    );
    // The bar closes once the action has finished writing.
    await bulk.waitFor({ state: 'detached' });
    await library.getByRole('checkbox', { name: `選取 Beta ${name}` }).check();
    await bulk.getByRole('button', { name: '設定圖示' }).click();
    await bulk.getByRole('textbox', { name: '批次圖示' }).fill('📘');
    await bulk.getByRole('button', { name: '套用' }).click();
    await until(
      async () => (await detail(beta)).frontmatter.icon === '📘',
      'icon'
    );
    // The bar closes once the action has finished writing.
    await bulk.waitFor({ state: 'detached' });
    await library.getByRole('checkbox', { name: `選取 Beta ${name}` }).check();
    await bulk
      .getByRole('combobox', { name: '移到工作區' })
      .selectOption(other);
    await until(async () => (await detail(beta)).workspaceId === other, 'move');
    // The bar closes once the action has finished writing.
    await bulk.waitFor({ state: 'detached' });
    await library.getByRole('checkbox', { name: `選取 Alpha ${name}` }).check();
    confirmNext = false;
    await bulk.getByRole('button', { name: '移到垃圾桶' }).click();
    assert(!(await detail(alpha)).frontmatter.deletedAt);
    assert(
      await library
        .getByRole('checkbox', { name: `選取 Alpha ${name}` })
        .isChecked()
    );
    assert(
      !(await library
        .getByText('移到垃圾桶：已處理 1 頁', { exact: true })
        .count())
    );
    await bulk.getByRole('button', { name: '移到垃圾桶' }).click();
    await until(
      async () => Boolean((await detail(alpha)).frontmatter.deletedAt),
      'trash'
    );
    await until(
      async () => !(await titles()).includes(`Alpha ${name}`),
      'trash hidden'
    );
    // Row star toggles one page.
    await library
      .getByRole('button', { name: `取消收藏 Gamma ${name}` })
      .click();
    await until(
      async () => !(await detail(gamma)).frontmatter.favorite,
      'unfavorite'
    );

    // Sidebar sections can be hidden from the Library.
    await library.getByRole('button', { name: '側欄' }).click();
    await library.getByRole('checkbox', { name: '頁面樹' }).uncheck();
    assert.equal(
      await page.getByRole('navigation', { name: '筆記頁面' }).count(),
      0
    );
    await library.getByRole('checkbox', { name: '頁面樹' }).check();
    await page.getByRole('navigation', { name: '筆記頁面' }).waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/library-${name}-390.png`,
    });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({
      path: `agent-screenshots/library-${name}-1280.png`,
    });
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: library tabs, recents, published, filters, search, columns, Back, bulk favorite/icon/move/trash in MDX, sidebar sections and mobile passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/library-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
