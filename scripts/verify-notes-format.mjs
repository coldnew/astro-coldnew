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
  await mkdtemp(path.join(os.tmpdir(), 'notes-format-'))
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
    const workspace = (await api('workspaces', { name: `Format ${name}` }))
      .workspace.id;
    const create = async (title, markdown) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId: workspace },
          markdown,
        })
      ).post;
    const target = await create('Linked target', 'Target.\n');
    const note = await create(
      'Format note',
      'Make this bold and italic, then link me here and also there.\n'
    );
    const read = async () =>
      (await api('pages')).posts.find((post) => post.id === note.id);
    const until = async (predicate) => {
      for (let i = 0; ; i++) {
        const post = await read();
        if (predicate(post.markdown)) return post.markdown;
        if (i > 80) throw Error(`Save not observed: ${post.markdown}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`
    );
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Format note'
    );
    const selectText = async (text) => {
      const points = await page
        .locator('.yoopta-editor')
        .evaluate((element, text) => {
          const walker = document.createTreeWalker(
            element,
            NodeFilter.SHOW_TEXT
          );
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            const start = node.textContent.indexOf(text);
            if (start < 0) continue;
            const range = document.createRange();
            range.setStart(node, start);
            range.setEnd(node, start + text.length);
            const rect = range.getBoundingClientRect();
            return {
              x: rect.x + 0.5,
              right: rect.right - 0.5,
              y: rect.y + rect.height / 2,
            };
          }
          throw new Error(`Text to select not found: ${text}`);
        }, text);
      await page.mouse.move(points.x, points.y);
      await page.mouse.down();
      await page.mouse.move(points.right, points.y, { steps: 12 });
      await page.mouse.up();
      await delay(300);
      assert.equal(
        await page.evaluate(() => window.getSelection().toString()),
        text
      );
      return points;
    };
    const menu = page.getByRole('menu', { name: '區塊操作' });
    const rightClick = async (text) => {
      const points = await selectText(text);
      await page.mouse.click((points.x + points.right) / 2, points.y, {
        button: 'right',
      });
      await menu.waitFor();
    };

    // Right-click on a selection: bold, shown as active, then italic.
    await rightClick('bold');
    const group = menu.getByRole('group', { name: '文字格式' });
    assert.equal(
      await group
        .getByRole('menuitemcheckbox', { name: '粗體' })
        .getAttribute('aria-checked'),
      'false'
    );
    await group.getByRole('menuitemcheckbox', { name: '粗體' }).click();
    await menu.waitFor({ state: 'detached' });
    await until((md) => md.includes('**bold**'));
    // The selection stays, so formatting can be stacked.
    assert.equal(
      await page.evaluate(() => window.getSelection().toString()),
      'bold'
    );
    await rightClick('bold');
    assert.equal(
      await menu
        .getByRole('menuitemcheckbox', { name: '粗體' })
        .getAttribute('aria-checked'),
      'true'
    );
    await page.keyboard.press('Escape');
    await rightClick('italic');
    await menu.getByRole('menuitemcheckbox', { name: '斜體' }).click();
    await until((md) => md.includes('*italic*') && md.includes('**bold**'));

    // Link editor: page search with keyboard.
    await rightClick('link me');
    await menu.getByRole('menuitem', { name: /連結…/ }).click();
    const field = menu.getByRole('textbox', { name: '連結網址或頁面' });
    await field.waitFor();
    assert(await field.evaluate((el) => el === document.activeElement));
    await field.fill('linked');
    // This workspace's page comes first; another run's page may be listed below.
    await menu
      .getByRole('menuitem', { name: /Linked target/ })
      .first()
      .waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes(`[link me](page:${target.id})`));

    // ⌘K on a selection opens the same editor; a bare domain becomes https.
    await selectText('there');
    await page.keyboard.press('ControlOrMeta+k');
    await field.waitFor();
    assert.equal(
      await page.getByRole('dialog', { name: '快速搜尋' }).count(),
      0
    );
    await field.fill('example.com/docs');
    await menu
      .getByRole('menuitem', { name: /https:\/\/example\.com\/docs/ })
      .waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes('[there](https://example.com/docs)'));

    // Unsafe targets are never offered.
    await rightClick('Make');
    await menu.getByRole('menuitem', { name: /連結…/ }).click();
    await field.fill('javascript:alert(1)');
    await menu.getByText('找不到頁面').waitFor();
    assert.equal(
      await menu.getByRole('menuitem', { name: /javascript/ }).count(),
      0
    );
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });

    // Right-clicking a link offers editing (prefilled) and removal.
    const linkMenu = page.getByRole('menu', { name: '連結操作' });
    const linked = page.locator('.yoopta-editor a', { hasText: 'there' });
    await linked.click({ button: 'right' });
    await linkMenu.getByRole('menuitem', { name: '編輯連結…' }).click();
    await field.waitFor();
    assert.equal(await field.inputValue(), 'https://example.com/docs');
    await field.fill('https://example.com/guide');
    await page.keyboard.press('Enter');
    await until((md) => md.includes('[there](https://example.com/guide)'));
    await linked.click({ button: 'right' });
    await linkMenu.getByRole('menuitem', { name: '移除連結' }).click();
    await until(
      (md) => !md.includes('example.com') && md.includes('also there')
    );

    // Floating toolbar on selection: strike and inline code.
    await selectText('Make this');
    const toolbar = page.getByRole('button', { name: '刪除線' });
    await toolbar.waitFor();
    await toolbar.click();
    await until((md) => md.includes('~~Make this~~'));
    await selectText('also');
    await page.getByRole('button', { name: '行內程式碼' }).click();
    await until((md) => md.includes('`also`'));

    // Clear formatting removes every mark from the selection.
    await rightClick('bold');
    await menu.getByRole('menuitem', { name: '清除格式' }).click();
    const final = await until((md) => !md.includes('**bold**'));
    assert(final.includes('*italic*'), final);
    assert(final.includes(`[link me](page:${target.id})`), final);

    // Undo reverts the last formatting step.
    await page.keyboard.press('ControlOrMeta+z');
    await until((md) => md.includes('**bold**'));

    await mkdir('agent-screenshots', { recursive: true });
    await rightClick('italic');
    await page.screenshot({
      path: `agent-screenshots/format-menu-${name}.png`,
    });
    await menu.getByRole('menuitem', { name: /連結…/ }).click();
    await field.fill('link');
    await page.screenshot({
      path: `agent-screenshots/format-link-${name}.png`,
    });
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: right-click bold/italic state, page and URL links, ⌘K link editor, unsafe URL rejection, link removal, toolbar strike/code, clear formatting and undo passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/format-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
