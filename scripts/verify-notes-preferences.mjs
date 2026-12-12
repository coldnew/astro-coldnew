import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * The settings window: shared preferences (week start, new-page layout,
 * spellcheck, start page) and a workspace's own settings (name, layout
 * override), each saved to workspaces.json and used by the app.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-preferences-'))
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
  const until = async (check, label) => {
    for (let i = 0; ; i++) {
      if (await check()) return;
      if (i > 50) throw new Error(`timed out: ${label}`);
      await delay(100);
    }
  };
  const preferences = async () => (await api('preferences')).preferences;
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `Prefs ${name}` }))
      .workspace.id;
    const start = (
      await api('page', {
        frontmatter: { title: `Start ${name}`, workspaceId: workspace },
        markdown: 'Start page.\n',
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
      `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(start.path)}`
    );
    await page.locator('[data-yoopta-block-id]').first().waitFor();
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    assert.equal(await title.getAttribute('spellcheck'), 'false');

    // 1. Settings open at 偏好設定, grouped by where each setting applies.
    await page.getByRole('button', { name: '設定', exact: true }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('heading', { name: '偏好設定', level: 1 }).waitFor();
    const nav = dialog.getByRole('navigation', { name: '設定分類' });
    for (const group of ['個人', `工作區：Prefs ${name}`, '伺服器', '此裝置'])
      await nav.getByRole('group', { name: group }).waitFor();
    const saved = dialog.getByRole('status').filter({ hasText: '設定已儲存' });
    const save = async (action) => {
      await action();
      await saved.waitFor();
    };
    await save(() =>
      dialog.getByLabel('週的第一天', { exact: true }).selectOption('1')
    );
    await save(() =>
      dialog.getByRole('switch', { name: '新頁面全寬', exact: true }).check()
    );
    await save(() =>
      dialog.getByRole('switch', { name: '拼字檢查', exact: true }).check()
    );
    await save(() =>
      dialog.getByLabel('開啟時顯示', { exact: true }).selectOption('last')
    );
    assert.deepEqual(await preferences(), {
      startPage: 'last',
      weekStart: 1,
      spellcheck: true,
      pageDefaults: { fullWidth: true, smallText: false, font: '' },
      sidebarHidden: [],
    });

    // 2. The workspace's own page: a layout override and a new name.
    await nav.getByRole('button', { name: '一般', exact: true }).click();
    await save(() =>
      dialog
        .getByLabel('此工作區新頁面字型', { exact: true })
        .selectOption('mono')
    );
    await dialog
      .getByLabel('工作區名稱', { exact: true })
      .fill(`Prefs renamed ${name}`);
    await save(() =>
      dialog.getByRole('button', { name: '重新命名', exact: true }).click()
    );
    await nav
      .getByRole('group', { name: `工作區：Prefs renamed ${name}` })
      .waitFor();
    const record = (await api('workspaces')).workspaces.find(
      (item) => item.id === workspace
    );
    assert.equal(record.name, `Prefs renamed ${name}`);
    assert.deepEqual(record.pageDefaults, { font: 'mono' });
    await dialog.getByRole('button', { name: '關閉設定', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });

    // 3. The app follows: spellcheck, the calendar's week, new pages.
    assert.equal(await title.getAttribute('spellcheck'), 'true');
    assert.equal(
      await page.locator('.cms-editor-surface').getAttribute('spellcheck'),
      'true'
    );
    await page.locator('.cms-side-row').hover();
    await page.getByLabel('選擇每日筆記日期').click();
    assert.equal(
      await page
        .locator('.cms-mini-calendar-grid .weekday')
        .first()
        .innerText(),
      '一'
    );
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '新增筆記', exact: true }).click();
    await until(
      () => page.locator('.note-full-width.note-font-mono').count(),
      'new page uses the full width (preference) and mono (workspace)'
    );

    // 4. Opening the app without a page goes to the last page opened.
    await page.goto(`${origin}/app?workspace=${workspace}`);
    await until(
      async () =>
        (await title.inputValue().catch(() => '')) === `Start ${name}`,
      'start page is the last page opened'
    );
    assert.match(page.url(), /path=/);

    assert.deepEqual(errors, []);
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/preferences-${name}.png`,
    });
    await browser.close();
    browser = null;
    // The next browser starts from the defaults again.
    await api('preferences', {
      startPage: 'home',
      weekStart: 0,
      spellcheck: false,
      pageDefaults: { fullWidth: false, smallText: false, font: '' },
    });
    console.log(
      `${name}: settings groups, shared preferences (week start, full width, spellcheck, start page), workspace rename and font override saved and applied passed.`
    );
  }
} finally {
  await browser?.close();
  server?.kill();
  await rm(root, { recursive: true, force: true });
}
