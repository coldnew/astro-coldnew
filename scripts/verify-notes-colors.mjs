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

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-colors-'))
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
    const home = (await api('workspaces', { name: `Colors ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Colors ${name}`, workspaceId: home },
        markdown:
          'Paint this word and underline that word.\n\nKeep <Mark color="teal">unknown</Mark> as is.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async () =>
      (await readFile(file, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label = 'markdown') => {
      for (let i = 0; ; i++) {
        const text = await body();
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    await page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Paint this word' })
      .waitFor();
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

    // Text color and background from the right-click menu.
    await rightClick('this word');
    await menu
      .getByRole('group', { name: '文字顏色' })
      .getByRole('menuitemradio', { name: '文字顏色：紅色' })
      .click();
    await until((md) => md.includes('<Mark color="red">this word</Mark>'));
    const painted = page.locator('.yoopta-editor .note-color-red', {
      hasText: 'this word',
    });
    await painted.waitFor();
    const red = await painted.evaluate((el) => getComputedStyle(el).color);
    assert.equal(red, 'rgb(212, 76, 71)');
    await rightClick('this word');
    assert.equal(
      await menu
        .getByRole('menuitemradio', { name: '文字顏色：紅色' })
        .getAttribute('aria-checked'),
      'true'
    );
    await menu.getByRole('menuitemradio', { name: '背景顏色：黃色' }).click();
    await until((md) =>
      md.includes('<Mark color="red" bg="yellow">this word</Mark>')
    );

    // Underline from the menu, then ⌘U toggles it off again.
    await rightClick('that word');
    await menu
      .getByRole('group', { name: '文字格式' })
      .getByRole('menuitemcheckbox', { name: '底線' })
      .click();
    await until((md) => md.includes('<u>that word</u>'));
    await selectText('that word');
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+u' : 'Control+u'
    );
    await until((md) => md.includes('underline that word.'));
    // The floating toolbar has underline too.
    await selectText('underline');
    await page
      .locator('.cms-format-toolbar')
      .getByRole('button', { name: '底線' })
      .click();
    await until((md) => md.includes('<u>underline</u> that word.'));
    await selectText('underline');
    await page
      .locator('.cms-format-toolbar')
      .getByRole('button', { name: '底線' })
      .click();
    await until((md) => md.includes('and underline that word.'));

    // Back to the default color removes the attribute; clearing removes the rest.
    await rightClick('this word');
    await menu.getByRole('menuitemradio', { name: '文字顏色：預設' }).click();
    await until((md) => md.includes('<Mark bg="yellow">this word</Mark>'));
    await rightClick('this word');
    await menu.getByRole('menuitem', { name: '清除格式' }).click();
    const cleared = await until((md) =>
      md.startsWith('Paint this word and underline that word.')
    );
    // The unknown color stayed exactly as written.
    assert(cleared.includes('Keep <Mark color="teal">unknown</Mark> as is.'));

    // The preview renders the same colors.
    await rightClick('Paint');
    await menu.getByRole('menuitemradio', { name: '背景顏色：藍色' }).click();
    await until((md) => md.includes('<Mark bg="blue">Paint</Mark>'));
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const mark = preview.locator('.note-bg-blue', { hasText: 'Paint' });
    await mark.waitFor();
    assert.equal(
      await mark.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(231, 243, 248)'
    );
    await preview.close();

    // Dark theme uses the dark palette.
    await page.getByRole('combobox', { name: '外觀' }).selectOption('dark');
    const blue = page.locator('.yoopta-editor .note-bg-blue');
    assert.equal(
      await blue.evaluate((el) => getComputedStyle(el).backgroundColor),
      'rgb(20, 58, 78)'
    );
    await page.screenshot({ path: `agent-screenshots/colors-${name}.png` });

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: text and background colors, underline (menu and ⌘U), default and clear, unknown colors preserved, preview and dark palette passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/colors-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
