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
  await mkdtemp(path.join(os.tmpdir(), 'notes-commands-'))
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
  const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Commands ${name}` }))
      .workspace.id;
    const note = (
      await api('page', {
        frontmatter: { title: `Command note ${name}`, workspaceId: home },
        markdown: 'Body.\n',
      })
    ).post;

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    const palette = page.getByRole('dialog', { name: '快速搜尋' });
    const input = palette.getByRole('combobox', { name: '搜尋筆記' });
    const openPalette = async () => {
      await page.keyboard.press(`${MOD}+k`);
      await input.waitFor();
    };

    // > lists actions; Enter runs the highlighted one.
    await openPalette();
    await input.fill('>');
    await palette
      .getByRole('group', { name: '動作' })
      .getByRole('option', { name: /新增頁面/ })
      .waitFor();
    await input.fill('>深色');
    await palette.getByRole('option', { name: /切換到深色/ }).waitFor();
    await input.press('Enter');
    await palette.waitFor({ state: 'detached' });
    await page.waitForFunction(() =>
      document.documentElement.classList.contains('dark')
    );

    // A plain query shows matching actions above pages.
    await openPalette();
    await input.fill('待辦');
    const first = palette.getByRole('option').first();
    await first.filter({ hasText: '開啟待辦' }).waitFor();
    await input.press('Enter');
    await page.getByRole('region', { name: '待辦' }).waitFor();

    // Pages are still found, and actions can create a page.
    await openPalette();
    await input.fill(`Command note ${name}`);
    await palette
      .getByRole('group', { name: '搜尋結果' })
      .getByRole('option')
      .first()
      .click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Command note ${name}`
    );
    await openPalette();
    await input.fill('新增頁面');
    await input.press('Enter');
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        '未命名筆記'
    );

    // ⌘? shows every shortcut.
    await page.locator('[aria-label="筆記標題"]').press(`${MOD}+Shift+Slash`);
    const help = page.getByRole('dialog', { name: '鍵盤快捷鍵' });
    await help.getByText('今天的每日筆記').waitFor();
    await help.getByText('在側邊預覽連結的頁面').waitFor();
    await page.keyboard.press('Escape');
    await help.waitFor({ state: 'detached' });

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: ⌘K > actions, matching actions above pages, theme/tasks/new page actions, page search and ⌘? shortcut list passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/commands-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
