import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { webkit } from 'playwright';

/**
 * `/twitter` (like `/github`) inserts an X post block: paste the post's
 * address and it becomes a card, translated to Traditional Chinese when
 * asked. The fetch is stubbed in the browser; nothing reaches X or a
 * model. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-x-slash-'))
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
    if (i > 160 || server.exitCode !== null) throw Error(logs);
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
      frontmatter: { title: 'X slash', workspaceId: 'blog' },
      markdown: '第一段。\n',
    })
  ).post;
  const read = async () =>
    (await api(`page?path=${encodeURIComponent(note.path)}`)).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const current = await read();
      if (predicate(current.markdown)) return current;
      if (i > 120)
        throw new Error(`Save not observed: ${current.markdown.slice(-800)}`);
      await delay(100);
    }
  };
  browser = await webkit.launch();
  const page = await browser.newPage({
    viewport: { width: 1180, height: 820 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const asked = [];
  await page.route('**/api/workspace/ai/twitter', async (route) => {
    asked.push(route.request().postDataJSON());
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        post: {
          author: 'Pablo',
          handle: '@pablo',
          timestamp: '2026-11-10',
          sourceUrl: 'https://x.com/pablo/status/777',
          fetchedAt: '2026-11-12T00:00:00.000Z',
          text: 'Hola mundo',
          lang: 'es',
          translation: '哈囉，世界',
        },
        summary: '',
        summaryError: '',
        translationError: '',
      }),
    });
  });
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const first = page
    .locator('[data-slate-string]')
    .filter({ hasText: '第一段。' })
    .first();
  await first.waitFor();
  const caretAtEnd = async () => {
    await delay(400);
    const text = page
      .locator('[data-slate-string]')
      .filter({ hasText: '第一段。' })
      .first();
    await text.click();
    await text.evaluate((node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      range.collapse(false);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
    });
    await delay(150);
  };
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('/twitter', { delay: 40 });
  await page.locator('.cms-slash-menu').filter({ hasText: 'X 貼文' }).waitFor();
  await page.keyboard.press('Enter');
  const field = page.getByRole('textbox', { name: 'X／Twitter 貼文網址' });
  await field.waitFor();
  await page.waitForFunction(
    () =>
      document.activeElement?.getAttribute('aria-label') ===
      'X／Twitter 貼文網址'
  );
  // The typed "/twitter" is gone from the paragraph.
  assert(
    !(await page.locator('.yoopta-editor').innerText()).includes('/twitter')
  );
  // Not a valid post address: nothing is fetched.
  await field.fill('https://example.com/a');
  await page.getByRole('button', { name: '建立卡片' }).click();
  await page
    .getByRole('alert')
    .filter({ hasText: '/status/' })
    .or(page.getByRole('alert').filter({ hasText: 'x.com' }))
    .first()
    .waitFor();
  assert.equal(asked.length, 0);
  await field.fill('https://x.com/pablo/status/777');
  await page.getByRole('button', { name: '建立卡片' }).click();
  const card = page.locator('.x-post-card').filter({ hasText: '哈囉，世界' });
  await card.waitFor();
  assert.deepEqual(asked[0], {
    url: 'https://x.com/pablo/status/777',
    summarize: false,
    translate: true,
  });
  assert(await card.getByText('譯自西班牙語').isVisible());
  const done = await saved(
    (markdown) =>
      markdown.includes('<XPostCard lang="es" translation="哈囉，世界"') &&
      markdown.includes('Hola mundo')
  );
  assert(done.markdown.startsWith('第一段。'), done.markdown);
  // A second card with translation unchecked sends translate: false.
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('/tweet', { delay: 40 });
  await page.locator('.cms-slash-menu').filter({ hasText: 'X 貼文' }).waitFor();
  await page.keyboard.press('Enter');
  await field.waitFor();
  await page.getByRole('checkbox', { name: '翻譯成繁體中文' }).uncheck();
  await field.fill('https://x.com/pablo/status/778');
  await page.getByRole('button', { name: '建立卡片' }).click();
  await page.waitForFunction(
    () => document.querySelectorAll('.x-post-card').length === 2
  );
  assert.equal(asked.at(-1).translate, false);
  await saved((markdown) => markdown.split('<XPostCard').length === 3);
  // After a reload both cards are still there; no empty form is left.
  await page.reload();
  await page
    .locator('.x-post-card')
    .filter({ hasText: '哈囉，世界' })
    .first()
    .waitFor();
  await page.waitForFunction(
    () => document.querySelectorAll('.x-post-card').length === 2
  );
  assert.equal(await page.locator('.cms-x-post-empty').count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    '/twitter and /tweet insert an X post block; a pasted address becomes a card (translated when asked) that saves and reloads; invalid addresses are refused before any fetch.'
  );
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('close', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
