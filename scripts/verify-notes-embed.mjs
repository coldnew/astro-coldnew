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
  await mkdtemp(path.join(os.tmpdir(), 'notes-embed-'))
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
  const VIDEO = 'https://www.youtube.com/watch?v=dQw4w9WgXcQ';
  const PLAYER = 'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ';

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const note = (
      await api('page', {
        frontmatter: { title: `Embeds ${name}`, workspaceId: 'blog' },
        markdown: 'Watch.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const until = async (check, label) => {
      for (let i = 0; ; i++) {
        const text = await readFile(file, 'utf8');
        if (check(text)) return text;
        if (i > 100) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    // Nothing leaves the machine: every outside request is recorded and
    // answered locally.
    const outside = [];
    await context.route(
      (url) => !url.href.startsWith(origin) && /^https?:/.test(url.href),
      (route) => {
        outside.push(route.request().url());
        return route.fulfill({
          contentType: 'text/html',
          body: '<title>player</title><p id="player">player loaded</p>',
        });
      }
    );
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Watch.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await delay(200);
    await page.keyboard.type('/嵌入網頁', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '點擊才載入' })
      .waitFor();
    await page.keyboard.press('Enter');
    const input = page.getByLabel('嵌入網址');
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '嵌入網址'
    );
    // An unsupported site is refused with the list of providers.
    await page.keyboard.type('https://example.com/video');
    await input.press('Enter');
    await page
      .getByRole('alert')
      .filter({ hasText: '這個網址不能嵌入' })
      .waitFor();
    await input.fill(VIDEO);
    await input.press('Enter');
    await until((md) => md.includes(`<Embed url="${VIDEO}" />`), 'embed saved');
    const frame = page.frameLocator('.cms-embed iframe');
    const load = frame.getByRole('link', { name: /載入 YouTube/ });
    await load.waitFor();
    assert.equal(await load.getAttribute('href'), PLAYER);
    assert.deepEqual(outside, [], 'nothing loads before the click');
    await load.click();
    await frame.locator('#player').waitFor();
    assert.deepEqual(outside, [PLAYER]);

    // The private preview renders the same click-to-load frame.
    outside.length = 0;
    const preview = await context.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const shown = preview.frameLocator('figure.note-embed iframe');
    await shown.getByRole('link', { name: /載入 YouTube/ }).waitFor();
    const ratio = await preview
      .locator('figure.note-embed')
      .evaluate((el) => el.clientWidth / el.clientHeight);
    assert(Math.abs(ratio - 16 / 9) < 0.05, String(ratio));
    assert.deepEqual(outside, []);
    await preview.close();

    // Changing the address goes back to the form.
    await page.locator('.cms-embed').hover();
    await page.getByRole('button', { name: '更換嵌入網址' }).click();
    await page.getByLabel('嵌入網址').waitFor();

    await page.setViewportSize({ width: 390, height: 800 });
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      ),
      false
    );
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /嵌入網頁 with an unsupported address refused, YouTube saved as <Embed>, local card with no outside request until clicked, preview at 16:9, change address and 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/embed-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
