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
  await mkdtemp(path.join(os.tmpdir(), 'notes-columns-'))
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
    const note = (
      await api('page', {
        frontmatter: { title: `Columns ${name}`, workspaceId: 'blog' },
        markdown: 'Intro.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 100) throw Error(`${label}:\n${text}`);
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
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const text = (value) =>
      page
        .locator('[data-yoopta-block-id] [data-slate-string]')
        .filter({ hasText: value })
        .first();
    const caret = async (value, where = 'end') => {
      const box = await text(value).boundingBox();
      await page.mouse.click(
        where === 'end' ? box.x + box.width - 1 : box.x + 1,
        box.y + box.height / 2
      );
      await delay(150);
      await page.keyboard.press(where === 'end' ? 'End' : 'Home');
    };
    const blocks = () => page.locator('[data-yoopta-block-id]').count();
    await text('Intro.').waitFor();
    await caret('Intro.');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const node = window.getSelection()?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      return !element
        ?.closest('[data-yoopta-block-id]')
        ?.textContent?.replace(/\uFEFF/g, '');
    });
    // People never type within 50 ms of the caret reaching the new line.
    await delay(50);
    await page.keyboard.type('/兩欄', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '並排的兩欄文字' })
      .waitFor();
    await page.keyboard.press('Enter');
    await until(
      (md) =>
        md ===
        'Intro.\n\n<Columns>\n<Column>\n\n左欄\n\n</Column>\n<Column>\n\n右欄\n\n</Column>\n</Columns>\n',
      'columns inserted'
    );
    const columns = page.locator('[data-knowledge="columns"]');
    await columns.waitFor();
    const count = await blocks();

    // Typing, Enter and Backspace stay inside a column.
    await caret('左欄');
    await page.keyboard.type(' A', { delay: 30 });
    await page.keyboard.press('Enter');
    await page.keyboard.type('Second', { delay: 30 });
    await until(
      (md) => md.includes('<Column>\n\n左欄 A\n\nSecond\n\n</Column>'),
      'new line in column'
    );
    assert.equal(await blocks(), count, 'no new editor block');
    await caret('Second', 'start');
    await page.keyboard.press('Backspace');
    await until(
      (md) => md.includes('<Column>\n\n左欄 ASecond\n\n</Column>'),
      'joined lines'
    );
    await caret('右欄', 'start');
    await page.keyboard.press('Backspace');
    await delay(800);
    assert.equal(
      await body(),
      'Intro.\n\n<Columns>\n<Column>\n\n左欄 ASecond\n\n</Column>\n<Column>\n\n右欄\n\n</Column>\n</Columns>\n',
      'Backspace at the start of a column changes nothing'
    );
    assert.equal(await blocks(), count);

    // Side by side here, stacked on a phone; still visual after reload.
    const tracks = () =>
      columns.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
      );
    assert.equal(await tracks(), 2);
    await page.setViewportSize({ width: 390, height: 800 });
    await page.reload();
    await columns.waitFor();
    assert.equal(await tracks(), 1);
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    assert.equal(overflow, false, 'no horizontal scroll at 390px');

    // The private preview shows the same columns.
    const preview = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const shown = preview.locator('.note-columns');
    await shown.waitFor();
    assert.deepEqual(await shown.locator('.note-column').allInnerTexts(), [
      '左欄 ASecond',
      '右欄',
    ]);
    assert.equal(
      await shown.evaluate(
        (el) => getComputedStyle(el).gridTemplateColumns.split(' ').length
      ),
      2
    );
    await preview.close();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /兩欄 inserts <Columns>, typing/Enter/Backspace stay in a column, column start protected, stacked at 390px without overflow, reload and preview passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/columns-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
