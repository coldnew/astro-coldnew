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
  await mkdtemp(path.join(os.tmpdir(), 'notes-emoji-'))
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
    const home = (await api('workspaces', { name: `Emoji ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Emoji ${name}`, workspaceId: home },
        markdown: 'Start here.\n',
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
    const dataRequests = [];
    page.on('request', (request) => {
      if (/compact|github/.test(request.url()))
        dataRequests.push(request.url());
    });
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Start here.' });
    await leaf.waitFor();
    assert.deepEqual(dataRequests, [], 'emoji data loads on first use only');
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    const picker = page.getByRole('listbox', { name: 'Emoji' });

    // Shortcode search; Enter replaces ":tada" with the emoji.
    await page.keyboard.type(' 好棒 :tada', { delay: 40 });
    await picker
      .getByRole('option', { name: /:tada:/ })
      .first()
      .waitFor();
    assert(dataRequests.length > 0);
    assert.match(await picker.getByRole('option').first().textContent(), /🎉/);
    await page.keyboard.press('Enter');
    await until((md) => md.includes('好棒 🎉'));
    assert(!(await body()).includes(':tada'));

    // Chinese names, committed by an input method.
    await page.keyboard.type(' :', { delay: 40 });
    if (name === 'chromium') {
      // A real IME composition, committed like Zhuyin/Pinyin input does.
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Input.imeSetComposition', {
        text: '火箭',
        selectionStart: 2,
        selectionEnd: 2,
      });
      await cdp.send('Input.insertText', { text: '火箭' });
    } else {
      // Firefox has no IME automation: insert, then signal the commit.
      await page.keyboard.insertText('火箭');
      await page.evaluate(() =>
        document.activeElement?.dispatchEvent(
          new CompositionEvent('compositionend', { bubbles: true, data: '' })
        )
      );
    }
    await picker.getByRole('option', { name: /火箭/ }).first().waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes('🎉 🚀'));

    // Times, unknown names and Escape leave the text alone.
    await page.keyboard.type(' 10:30 開會', { delay: 30 });
    await delay(300);
    assert.equal(await picker.count(), 0);
    await page.keyboard.type(' :zzqq', { delay: 40 });
    await delay(400);
    assert.equal(await picker.count(), 0);
    await page.keyboard.type(' :smile', { delay: 40 });
    await picker.waitFor();
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'detached' });
    await until((md) => md.includes('10:30 開會 :zzqq :smile'));

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: : emoji picker with shortcodes and Chinese names, lazy data, times/unknown names/Escape left as text passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/emoji-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
