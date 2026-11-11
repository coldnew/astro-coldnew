import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
  await mkdtemp(path.join(os.tmpdir(), 'notes-multi-browser-'))
);
let server;
const browsers = [];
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
  server.stderr.on('data', (c) => (logs += c));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160 || server.exitCode !== null || server.signalCode !== null)
      throw Error(logs || 'Test server stopped');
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

  const note = (
    await api('page', {
      frontmatter: { title: 'Shared browser fixture', workspaceId: 'blog' },
      markdown: 'First paragraph.\n\nSecond paragraph.\n',
    })
  ).post;
  const errors = [];
  const clients = [];
  for (const engine of [chromium, firefox]) {
    const browser = await engine.launch();
    browsers.push(browser);
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    page.on('pageerror', (error) =>
      errors.push(`${engine.name()}: ${error.message}`)
    );
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: 'First paragraph.' })
      .waitFor();
    await page.evaluate(() => {
      window.__multiBrowserMarker = 'same-document';
    });
    clients.push(page);
  }
  const [a, b] = clients;
  for (const client of clients)
    await client
      .locator('.cms-page-presence')
      .filter({ hasText: '其他視窗正在檢視' })
      .waitFor();

  const title = (page) =>
    page.getByRole('textbox', { name: '筆記標題', exact: true });
  const text = (page, value) =>
    page.locator('[data-slate-string]').filter({ hasText: value });
  const append = async (page, value) => {
    await text(page, 'First paragraph.').first().click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
    );
    await page.keyboard.type(value);
  };
  await title(a).fill('Title synchronized from Chromium');
  await b.waitForFunction(
    () =>
      document.querySelector('[aria-label="筆記標題"]')?.value ===
      'Title synchronized from Chromium'
  );
  const savedNote = (await api(`page?id=${note.id}`)).post;
  note.path = savedNote.path;
  await append(a, ' Saved from Chromium.');
  await text(b, 'Saved from Chromium.').waitFor();
  await a.locator('.cms-save-status[data-state="saved"]').waitFor();
  assert.equal(
    await b.evaluate(() => window.__multiBrowserMarker),
    'same-document'
  );

  // Freeze B's debounce timers so A can save while B has unsaved edits.
  await b.clock.install();
  await b.clock.pauseAt(new Date());
  await b.route('**/api/workspace/**', (route) =>
    route.request().method() === 'GET' ||
    route.request().url().endsWith('/presence')
      ? route.continue()
      : route.abort()
  );
  await append(b, ' Firefox local draft.');
  await a
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在編輯' })
    .waitFor();
  await append(a, ' Chromium remote change.');
  await a.keyboard.press(
    process.platform === 'darwin' ? 'Meta+s' : 'Control+s'
  );
  await text(a, 'Chromium remote change.').waitFor();
  await b
    .locator('.cms-error')
    .filter({ hasText: '此頁已在其他地方修改' })
    .waitFor()
    .catch(async (error) => {
      console.log(
        'A',
        await a.locator('.cms-save-status, .cms-error').allTextContents()
      );
      console.log(
        'B',
        await b
          .locator('.cms-save-status, .cms-error, .cms-save-error')
          .allTextContents()
      );
      console.log('B text', (await b.locator('body').innerText()).slice(-7000));
      throw error;
    });
  await text(b, 'Firefox local draft.').waitFor();
  const disk = await readFile(path.join(pages, note.path), 'utf8');
  assert(disk.includes('Chromium remote change.'));
  assert(!disk.includes('Firefox local draft.'));

  // A clean browser follows the stable ID after an external rename.
  const moved = 'blog/renamed-between-browsers.mdx';
  await rename(path.join(pages, note.path), path.join(pages, moved));
  await a.waitForURL((url) => url.searchParams.get('path') === moved);
  await text(a, 'Chromium remote change.').waitFor();
  await text(b, 'Firefox local draft.').waitFor();
  assert.equal(
    await a.evaluate(() => window.__multiBrowserMarker),
    'same-document'
  );
  await a
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在編輯' })
    .waitFor();
  await b.clock.resume();
  await b.context().setOffline(true);
  await b
    .locator('.cms-page-presence')
    .filter({ hasText: '同頁連線確認中' })
    .waitFor();
  await b.context().setOffline(false);
  await b
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗正在檢視' })
    .waitFor();
  await b.close();
  await a.waitForFunction(() => !document.querySelector('.cms-page-presence'));
  assert.deepEqual(errors, []);
  console.log(
    'Chromium + Firefox simultaneously: title/body live sync, same-paragraph conflict preserves local input and disk, stable-ID rename, presence, reconnect and closing a peer passed.'
  );
} finally {
  await Promise.all(browsers.map((browser) => browser.close()));
  if (server && server.exitCode === null && server.signalCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
