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
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-page-settings-'))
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
    const home = (await api('workspaces', { name: `Layout ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: {
          title: `Layout ${name}`,
          workspaceId: home,
          custom: 'keep',
        },
        markdown: 'Some text to read.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const raw = () => readFile(file, 'utf8');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await raw();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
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
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const text = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Some text to read.' });
    await text.waitFor();
    const editorBox = () =>
      page.locator('.cms-editor .yoopta-editor').boundingBox();
    const narrow = (await editorBox()).width;
    const settings = page.getByRole('dialog', { name: '頁面設定' });
    const open = async () => {
      if (!(await settings.isVisible()))
        await page
          .getByRole('button', { name: '頁面設定', exact: true })
          .click();
      await settings.waitFor();
    };
    const style = (property) =>
      page
        .locator('.cms-editor .yoopta-editor')
        .evaluate((el, p) => getComputedStyle(el)[p], property);

    await open();
    await settings.getByRole('checkbox', { name: '全寬' }).check();
    await until((md) => /\nfullWidth: true\n/.test(md), 'fullWidth');
    assert((await editorBox()).width > narrow + 100);
    await settings.getByRole('checkbox', { name: '小字' }).check();
    await until((md) => /\nsmallText: true\n/.test(md), 'smallText');
    assert.equal(await style('fontSize'), '14px');
    await settings.getByRole('radio', { name: /襯線/ }).click();
    await until((md) => /\nfont: serif\n/.test(md), 'font');
    assert.match(await style('fontFamily'), /Serif|Songti|Georgia/);

    // Locking stops edits until unlocked.
    await settings.getByRole('checkbox', { name: '鎖定頁面' }).check();
    await until((md) => /\nlocked: true\n/.test(md), 'locked');
    await page.keyboard.press('Escape');
    await page.getByText('此頁已鎖定').waitFor();
    await text.click();
    await page.keyboard.type(' typed');
    await delay(1500);
    assert(!(await raw()).includes('typed'));
    assert.equal(
      await page
        .getByRole('textbox', { name: '筆記標題' })
        .getAttribute('readonly'),
      ''
    );
    await page.getByRole('button', { name: '解除鎖定' }).click();
    await until((md) => !md.includes('locked:'), 'unlocked');
    await delay(500);
    // Playwright can send the first key before the browser has dispatched the
    // click's selectionchange; the editor then still holds the caret from the
    // click made while locked. Wait for that event, not for a fixed time.
    await page.evaluate(() => {
      window.caretMoved = new Promise((resolve) =>
        document.addEventListener('selectionchange', resolve, { once: true })
      );
    });
    const box = await text.boundingBox();
    await page.mouse.click(box.x + box.width - 2, box.y + box.height / 2);
    await page.evaluate(() => window.caretMoved);
    await page.keyboard.type('typed');
    // Editable again: the typed text is saved (caret lands near the end).
    await until((md) => md.includes('typed'), 'typing');

    // Turning settings off removes their keys; other fields stay.
    await open();
    await settings.getByRole('checkbox', { name: '全寬' }).uncheck();
    await settings.getByRole('checkbox', { name: '小字' }).uncheck();
    await settings.getByRole('radio', { name: /預設/ }).click();
    const cleaned = await until(
      (md) => !/fullWidth|smallText|font:/.test(md),
      'cleared'
    );
    assert.match(cleaned, /\ncustom: keep\n/);
    assert((await editorBox()).width <= narrow + 1);

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: full width, small text, serif font and lock saved as frontmatter, lock blocks edits until unlocked, turning off removes keys and keeps others passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/page-settings-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
