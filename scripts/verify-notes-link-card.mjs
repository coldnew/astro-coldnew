import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { webkit } from 'playwright';

/**
 * Links in the editor show a card on hover (on a tap with touch), as in
 * Notion: open in a new tab, copy, edit the address (tracking removed), or
 * remove the link. Page links open in the app instead. Temporary
 * workspace; nothing is fetched from other sites.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-link-card-'))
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

  const other = (
    await api('page', {
      frontmatter: { title: '另一頁', workspaceId: 'blog' },
      markdown: '另一頁的內容。\n',
    })
  ).post;
  const note = (
    await api('page', {
      frontmatter: { title: 'Link card', workspaceId: 'blog' },
      markdown: `看 [範例](https://example.com/a?id=1) 的說明。\n\n第二段 [下一頁](page:${other.id})。\n`,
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
  const context = await browser.newContext({
    viewport: { width: 1180, height: 820 },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await context.route('https://example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: '<title>Example</title>' })
  );
  let previewRequests = 0;
  await page.route('**/api/workspace/bookmark', (route) => {
    previewRequests++;
    return route.fulfill({
      json: {
        bookmark: {
          title: '範例預覽標題',
          description: '連結內容摘要',
          site: 'Example',
          image: '/missing-preview-image.webp',
        },
      },
    });
  });
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const link = page.locator('.yoopta-editor a[data-element-type="link"]', {
    hasText: '範例',
  });
  await link.waitFor();
  const card = page.getByRole('dialog', { name: '連結' });

  // 1. Hover shows the card with the address; leaving hides it.
  await link.hover();
  await card.waitFor();
  assert.equal(
    await card.locator('.cms-link-card-address').innerText(),
    'example.com/a?id=1'
  );
  await card.getByText('範例預覽標題').waitFor();
  assert.equal(
    await card.locator('.cms-link-card-preview p').innerText(),
    '連結內容摘要'
  );
  const open = card.getByRole('link', { name: '開啟' });
  assert.equal(await open.getAttribute('href'), 'https://example.com/a?id=1');
  assert.equal(await open.getAttribute('target'), '_blank');
  await page.mouse.move(5, 5);
  await card.waitFor({ state: 'detached' });

  // 2. 開啟 opens a new tab.
  await link.hover();
  await card.waitFor();
  const [tab] = await Promise.all([
    context.waitForEvent('page'),
    card.getByRole('link', { name: '開啟' }).click(),
  ]);
  assert.equal(tab.url(), 'https://example.com/a?id=1');
  await tab.close();
  await card.waitFor({ state: 'detached' });

  assert.equal(previewRequests, 1, 'hover again reuses metadata');

  // 3. Editing the address saves it without tracking.
  await link.hover();
  await card.waitFor();
  await card.getByRole('button', { name: '編輯連結' }).click();
  const field = card.getByRole('textbox', { name: '連結網址' });
  await field.fill('https://example.com/b?utm_source=x&page=2');
  await card.getByRole('button', { name: '儲存' }).click();
  await saved((markdown) =>
    markdown.includes('[範例](https://example.com/b?page=2)')
  );

  // 4. A click (what a tap does on the iPad) shows the card without
  // following the link; 移除連結 keeps the text.
  await link.click();
  await card.waitFor();
  assert.equal(context.pages().length, 1);
  await card.getByRole('button', { name: '移除連結' }).click();
  await saved(
    (markdown) =>
      markdown.includes('看 範例 的說明。') && !markdown.includes('example.com')
  );
  await card.waitFor({ state: 'detached' });

  // 5. A page link opens in the app instead of a new tab.
  const pageLink = page.locator('.yoopta-editor a[data-element-type="link"]', {
    hasText: '下一頁',
  });
  await pageLink.hover();
  await card.waitFor();
  assert.equal(await card.getByRole('button', { name: '開啟頁面' }).count(), 1);
  assert.equal(await card.getByRole('link', { name: '開啟' }).count(), 0);
  await card.getByRole('button', { name: '開啟頁面' }).click();
  await page.waitForFunction(
    () => document.querySelector('[aria-label="筆記標題"]')?.value === '另一頁'
  );
  assert.deepEqual(errors, []);
  console.log(
    'Link card: hover or tap shows it; open in a new tab, edit (tracking removed) and remove the link work; page links open in the app.'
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
