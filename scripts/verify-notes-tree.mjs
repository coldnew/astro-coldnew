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
  await mkdtemp(path.join(os.tmpdir(), 'notes-tree-'))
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
    const workspace = (await api('workspaces', { name: `Tree ${name}` }))
      .workspace.id;
    const parent = (
      await api('page', {
        frontmatter: {
          title: 'Parent page',
          workspaceId: workspace,
          icon: '📘',
        },
        markdown: 'Parent **body** with [link](https://a.example).\n',
      })
    ).post;
    const linker = (
      await api('page', {
        frontmatter: { title: 'Linking page', workspaceId: workspace },
        markdown: `Read [Parent page](page:${parent.id}) or [my own words](page:${parent.id}).\n`,
      })
    ).post;
    const posts = async () =>
      (await api('pages')).posts.filter(
        (post) => post.workspaceId === workspace
      );
    const until = async (predicate, label) => {
      for (let i = 0; ; i++) {
        const found = predicate(await posts());
        if (found) return found;
        // Autosave waits 900ms and a loaded CI runner can be slow.
        if (i > 200)
          throw Error(
            `${label} not observed: ${JSON.stringify((await posts()).map((p) => p.title))}`
          );
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await installTrashConfirmation(page);
    await page.goto(`${origin}/app?workspace=${workspace}`);
    const tree = page.getByRole('navigation', { name: '筆記頁面' });
    const row = (title) =>
      tree.locator('[data-page-path]').filter({ hasText: title }).first();
    await row('Parent page').waitFor();

    // "+" on a row starts a child page with its title selected.
    await row('Parent page').hover();
    await page
      .getByRole('button', { name: '在 Parent page 下新增子頁面' })
      .click();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '筆記標題'
    );
    await page.keyboard.type('Child page');
    const child = await until(
      (list) => list.find((post) => post.title === 'Child page'),
      'child'
    );
    assert.equal(child.parentId, parent.id);
    await row('Child page').waitFor();

    // "⋯" opens the page menu: rename another page in place.
    const menu = page.getByRole('menu', { name: '工作區操作' });
    const openMenu = async (pageTitle) => {
      await row(pageTitle).hover();
      await page
        .getByRole('button', { name: `${pageTitle} 的頁面選單` })
        .click();
      await menu.waitFor();
    };
    await page.waitForFunction(
      () => !document.querySelector('#notes-workspace')?.disabled
    );
    await openMenu('Parent page');
    await menu.getByRole('menuitem', { name: '重新命名' }).click();
    await page.waitForFunction(
      () =>
        document.activeElement?.getAttribute('aria-label') === '筆記標題' &&
        document.activeElement.value === 'Parent page'
    );
    await page.keyboard.type('Renamed parent');
    await until(
      (list) =>
        list.find(
          (post) => post.id === parent.id && post.title === 'Renamed parent'
        ),
      'rename'
    );
    // Links that showed the old title follow the rename; custom text stays.
    await until(
      (list) =>
        list.find(
          (post) =>
            post.id === linker.id &&
            post.markdown ===
              `Read [Renamed parent](page:${parent.id}) or [my own words](page:${parent.id}).\n`
        ),
      'link retitle'
    );

    // Duplicate copies the MDX body and frontmatter into a new private page.
    await openMenu('Renamed parent');
    await menu.getByRole('menuitem', { name: '建立副本' }).click();
    const copy = await until(
      (list) => list.find((post) => post.title === 'Renamed parent 的副本'),
      'copy'
    );
    assert.notEqual(copy.id, parent.id);
    assert.equal(copy.icon, '📘');
    assert.equal(copy.published, false);
    const detail = (await api(`page?path=${encodeURIComponent(copy.path)}`))
      .post;
    assert.equal(
      detail.markdown,
      'Parent **body** with [link](https://a.example).\n'
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Renamed parent 的副本'
    );

    // Trash the open copy: it leaves the tree and the app goes home.
    await openMenu('Renamed parent 的副本');
    await menu.getByRole('menuitem', { name: '移到垃圾桶' }).click();
    await until(
      (list) => list.find((post) => post.id === copy.id && post.deletedAt),
      'trash'
    );
    await page.getByRole('heading', { name: `Tree ${name}` }).waitFor();
    assert.equal(await row('的副本').count(), 0);
    // The original and child are untouched.
    const remaining = await posts();
    assert(remaining.find((post) => post.id === parent.id && !post.deletedAt));
    assert(remaining.find((post) => post.id === child.id && !post.deletedAt));

    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: sidebar + child page, ⋯ rename with links following, duplicate (MDX body, icon, private) and trash passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/tree-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
