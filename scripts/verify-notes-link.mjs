import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { webkit } from 'playwright';

/**
 * `/連結` (also found as /link, /twitter, /github, /書籤) inserts one
 * block: paste an address, then keep it as a link or make it the matching
 * card (X post, GitHub repository, bookmark). Cards can turn back into a
 * plain link. Every fetch is stubbed in the browser; nothing reaches X,
 * GitHub, other sites or a model. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-link-'))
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
        summary: 'AI_X_SUMMARY',
        summaryError: '',
        translationError: '',
      }),
    });
  });
  await page.route('**/api/workspace/bookmark', async (route) => {
    asked.push({ bookmark: route.request().postDataJSON().url });
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({
        bookmark: {
          url: 'https://example.com/guide',
          title: '範例指南',
          description: '說明',
          site: 'example.com',
        },
      }),
    });
  });
  await page.route('**/api/workspace/ai', (route) =>
    route.fulfill({
      json: { text: 'AI_BOOKMARK_SUMMARY' },
    })
  );
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  await page
    .locator('[data-slate-string]')
    .filter({ hasText: '第一段。' })
    .first()
    .waitFor();
  const caretAtEnd = async () => {
    await delay(400);
    const text = page
      .locator('[data-slate-string]')
      .filter({ hasText: '第一段。' })
      .first();
    const box = await text.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(150);
  };
  const field = page.getByRole('textbox', { name: '連結網址' });
  /** Types /query at a new line after the first paragraph, opens 連結. */
  const openLink = async (query) => {
    await caretAtEnd();
    await page.keyboard.press('Enter');
    await delay(250);
    await page.keyboard.type(`/${query}`, { delay: 40 });
    const menu = page.locator('.cms-slash-menu');
    await menu.filter({ hasText: '連結' }).waitFor();
    // The separate GitHub, bookmark and X items are gone.
    const names = (await menu.locator('button').allInnerTexts()).map(
      (name) => name.trim().split('\n')[0]
    );
    assert(names.includes('連結'), `${query}: ${names.join(' | ')}`);
    for (const gone of ['GitHub 卡片', '書籤', 'X 貼文'])
      assert(!names.includes(gone), `${query}: ${gone} is still listed`);
    await page.keyboard.press('Enter');
    await field.waitFor();
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '連結網址'
    );
  };

  // "/" inside a word or address stays a plain slash; after a space it
  // opens the menu.
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('and/or https://x.com/a', { delay: 40 });
  await delay(300);
  assert.equal(await page.locator('.cms-slash-menu').count(), 0);
  await page.keyboard.type(' /', { delay: 40 });
  await page.locator('.cms-slash-menu').waitFor();
  await page.keyboard.press('Escape');
  for (let i = 0; i < 4; i++) await page.keyboard.press('ControlOrMeta+z');
  await page.waitForFunction(
    () =>
      !document.querySelector('.yoopta-editor')?.textContent?.includes('and/or')
  );
  await delay(200);

  // A fresh browser has nothing under 最近使用 yet.
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('/', { delay: 40 });
  await page.locator('.cms-slash-menu').waitFor();
  assert.equal(
    await page
      .locator('.cms-slash-group')
      .filter({ hasText: '最近使用' })
      .count(),
    0
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await delay(200);

  // 1. /twitter: an X post becomes its card with a private summary.
  await openLink('twitter');
  assert(
    !(await page.locator('.yoopta-editor').innerText()).includes('/twitter')
  );
  await field.fill('不是網址');
  assert(
    await page
      .getByRole('button', { name: '插入連結', exact: true })
      .isDisabled()
  );
  await field.fill('https://x.com/pablo/status/777?s=20&t=abc');
  assert.deepEqual(
    await page.locator('.cms-link-picker button').allTextContents(),
    ['插入連結', '轉為卡片']
  );
  await page.getByRole('button', { name: '轉為卡片' }).click();
  const card = page.locator('.x-post-card').filter({ hasText: '哈囉，世界' });
  await card.waitFor();
  assert.deepEqual(asked[0], {
    url: 'https://x.com/pablo/status/777',
    summarize: true,
    translate: false,
  });
  await saved((markdown) =>
    markdown.includes('<XPostCard lang="es" translation="哈囉，世界"')
  );
  const xNote = await read();
  assert(
    xNote.frontmatter.annotations?.some(
      (entry) => entry.text.includes('AI_X_SUMMARY') && entry.export === false
    )
  );
  assert(!xNote.markdown.includes('AI_X_SUMMARY'));
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();

  // Tab completes the typed name: /lin → /link, and Enter inserts it.
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('/lin', { delay: 40 });
  await page.locator('.cms-slash-menu').filter({ hasText: '連結' }).waitFor();
  // Before Tab, what it would add shows in gray after the caret and in
  // the menu; nothing is typed yet.
  const ghost = page.locator('.cms-slash-inline-ghost');
  await ghost.waitFor();
  assert.equal(await ghost.innerText(), 'k');
  assert.equal(await page.locator('.cms-slash-ghost').innerText(), 'k');
  const caret = await page.evaluate(() => {
    const rect = window.getSelection().getRangeAt(0).getClientRects()[0];
    return { right: rect.right, top: rect.top };
  });
  const ghostBox = await ghost.boundingBox();
  assert(
    Math.abs(ghostBox.x - caret.right) <= 2,
    JSON.stringify({ ghostBox, caret })
  );
  assert(
    Math.abs(ghostBox.y - caret.top) <= 4,
    JSON.stringify({ ghostBox, caret })
  );
  assert(!(await page.locator('.yoopta-editor').innerText()).includes('/link'));
  await page.keyboard.press('Tab');
  await page.waitForFunction(() =>
    document.querySelector('.yoopta-editor')?.textContent?.includes('/link')
  );
  // 連結 stays highlighted, so Enter would insert it.
  assert.match(
    await page.locator('.cms-slash-menu button.selected').innerText(),
    /^連結/
  );
  await ghost.waitFor({ state: 'detached' });
  // Tab again changes nothing: /link already names 連結.
  await page.keyboard.press('Tab');
  await delay(150);
  assert(
    !(await page.locator('.yoopta-editor').innerText()).includes('/linkk')
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await delay(200);

  // 2. /github: kept as a plain link (no fetch), tracking removed.
  await openLink('github');
  await field.fill('https://github.com/joe/repo?utm_source=share');
  await page.getByRole('button', { name: '轉為卡片' }).waitFor();
  await page.getByRole('button', { name: '插入連結', exact: true }).click();
  await saved((markdown) =>
    markdown.includes(
      '[https://github.com/joe/repo](<https://github.com/joe/repo>)'
    )
  );
  assert.equal(asked.length, 1);

  // 3. /書籤 finds it too (keywords); any page becomes a bookmark card,
  // which can turn back into a link titled like the page.
  await openLink('bookmark');
  await field.fill('https://example.com/guide?fbclid=abc');
  await page.getByRole('button', { name: '轉為卡片' }).click();
  await page.locator('.cms-bookmark').filter({ hasText: '範例指南' }).waitFor();
  assert.deepEqual(asked.at(-1), { bookmark: 'https://example.com/guide' });
  await saved((markdown) =>
    markdown.includes('<Bookmark url="https://example.com/guide"')
  );
  const bookmarkNote = await read();
  assert(
    bookmarkNote.frontmatter.annotations?.some(
      (entry) =>
        entry.text.includes('AI_BOOKMARK_SUMMARY') && entry.export === false
    )
  );
  assert(!bookmarkNote.markdown.includes('AI_BOOKMARK_SUMMARY'));
  await page.getByRole('button', { name: '關閉批注', exact: true }).click();
  await page.locator('.cms-bookmark').hover();
  await page.getByRole('button', { name: '改成一般連結' }).click();
  await saved(
    (markdown) =>
      markdown.includes('[範例指南](<https://example.com/guide>)') &&
      !markdown.includes('<Bookmark')
  );

  // 4. The X card turns back into a plain link from its options.
  await card.getByRole('button', { name: '貼文卡片排版' }).click();
  await page.getByRole('button', { name: '改成一般連結' }).click();
  const done = await saved(
    (markdown) =>
      markdown.includes(
        '[https://x.com/pablo/status/777](<https://x.com/pablo/status/777>)'
      ) && !markdown.includes('<XPostCard')
  );
  assert(done.markdown.startsWith('第一段。'), done.markdown);
  assert(!/utm_|fbclid|[?&]s=20/.test(done.markdown), done.markdown);

  // The bare / menu now starts with 最近使用: 連結 (used three times),
  // highlighted, then all blocks.
  await caretAtEnd();
  await page.keyboard.press('Enter');
  await delay(250);
  await page.keyboard.type('/', { delay: 40 });
  const menu = page.locator('.cms-slash-menu');
  await menu.locator('.cms-slash-group', { hasText: '最近使用' }).waitFor();
  // Then the sections, in order, each listed once.
  const groups = (await menu.locator('.cms-slash-group').allInnerTexts()).map(
    (group) => group.trim()
  );
  assert.deepEqual(groups.slice(0, 5), [
    '最近使用',
    '文字',
    '清單',
    '媒體',
    '連結與卡片',
  ]);
  assert.equal(new Set(groups).size, groups.length, groups.join(' | '));
  const first = await menu.locator('button').first().innerText();
  assert.match(first, /^連結/);
  assert.match(await menu.locator('button.selected').innerText(), /^連結/);
  // Each item shows its name to type; for 連結 that is /link.
  assert.equal(
    await menu.locator('button.selected .cms-slash-alias').innerText(),
    '/link'
  );
  // While typing, it shows the matching name: /gi → /github.
  await page.keyboard.type('gi', { delay: 40 });
  await page.waitForFunction(
    () =>
      document.querySelector('.cms-slash-menu button.selected .cms-slash-alias')
        ?.textContent === '/github'
  );
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  // Typing filters as before; the recent group is only for a bare /.
  await page.keyboard.type('im', { delay: 40 });
  await menu.filter({ hasText: '圖片' }).waitFor();
  await page.waitForFunction(
    () =>
      !document
        .querySelector('.cms-slash-menu')
        ?.textContent?.includes('最近使用')
  );
  // A query lists best matches under one heading.
  assert.deepEqual(
    (await menu.locator('.cms-slash-group').allInnerTexts()).map((group) =>
      group.trim()
    ),
    ['區塊']
  );
  await page.keyboard.press('Escape');
  await page.keyboard.press('ControlOrMeta+z');
  await delay(200);
  const stored = await page.evaluate(() =>
    JSON.parse(localStorage.getItem('notes-slash-recent') || '{}')
  );
  assert(stored.LinkPicker?.count >= 3, JSON.stringify(stored));

  // 5. After a reload the links are there and no empty 連結 block is left.
  assert.deepEqual(errors, []);
  await page.reload();
  await page
    .locator('.yoopta-editor a[href="https://x.com/pablo/status/777"]')
    .first()
    .waitFor();
  assert.equal(await page.locator('.cms-link-picker').count(), 0);
  // WebKit reports requests the reload itself cancelled; nothing else.
  assert.deepEqual(
    errors.filter((error) => !/due to access control checks/.test(error)),
    []
  );
  console.log(
    '連結 (/twitter, /github, /bookmark): two choices create a link or card with a private AI annotation (X post and bookmark), tracking removed; cards turn back into links; nothing unsaved is left after a reload.'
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
