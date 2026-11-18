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
  await mkdtemp(path.join(os.tmpdir(), 'notes-heading-links-'))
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
    const guide = (
      await api('page', {
        frontmatter: { title: `Guide ${name}`, workspaceId: 'blog' },
        markdown: `## 安裝\n\nInstall.\n\n${'Filler.\n\n'.repeat(40)}## 設定 Setup\n\nConfigure.\n`,
      })
    ).post;
    const note = (
      await api('page', {
        frontmatter: { title: `Reader ${name}`, workspaceId: 'blog' },
        markdown: '## 本頁標題\n\nSee.\n',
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
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'See.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    await page.keyboard.press('End');

    // [[Page#heading offers that page's headings.
    await page.keyboard.type(` [[Guide ${name}#設`, { delay: 40 });
    const menu = page.getByRole('listbox', { name: '連結到頁面' });
    await menu.getByRole('option', { name: /設定 Setup/ }).waitFor();
    assert.equal(await menu.getByRole('option').count(), 1);
    await page.keyboard.press('Enter');
    await until(
      (md) =>
        md.includes(
          `See. [Guide ${name} › 設定 Setup](page:${guide.id}#設定-setup)`
        ),
      'heading link'
    );
    // [[# links to a heading on this page.
    await page.keyboard.type('[[#本頁', { delay: 40 });
    await menu.getByRole('option', { name: /本頁標題/ }).waitFor();
    await page.keyboard.press('Enter');
    await until(
      (md) => md.includes('[本頁標題](#本頁標題)'),
      'same-page heading link'
    );

    // ⌘/Ctrl-click opens the page at that heading.
    const link = page.locator('a[href^="page:"]', { hasText: '設定 Setup' });
    await link.click({
      modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'],
    });
    await page.waitForURL((url) => url.searchParams.get('path') === guide.path);
    // The heading is scrolled into view (and flashed).
    await page.waitForFunction(() => {
      const block = [
        ...document.querySelectorAll('[data-yoopta-block-id]'),
      ].find((item) => item.textContent?.includes('設定 Setup'));
      const box = block?.getBoundingClientRect();
      return box && box.top >= 0 && box.bottom <= window.innerHeight;
    });

    // The private preview links to the heading id.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const href = await preview
      .locator('a', { hasText: '設定 Setup' })
      .getAttribute('href');
    assert.equal(
      decodeURIComponent(href),
      `/preview?page=${guide.id}#設定-setup`
    );
    await preview.goto(`${origin}${href}`);
    await preview.locator('[id="設定-setup"]').waitFor({ state: 'attached' });
    await preview.close();

    // The heading link counts as a backlink of the guide.
    const backlinks = await api(
      `backlinks?path=${encodeURIComponent(guide.path)}`
    );
    assert(
      JSON.stringify(backlinks).includes(note.id),
      JSON.stringify(backlinks)
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: [[Page#heading and [[# pickers, page:ID#slug and #slug in MDX, ⌘-click opening at the heading, preview heading ids and backlinks passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/heading-links-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
