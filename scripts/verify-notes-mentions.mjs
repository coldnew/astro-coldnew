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
  await mkdtemp(path.join(os.tmpdir(), 'notes-mentions-'))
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
  const pad = (n) => String(n).padStart(2, '0');
  const day = (offset) => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  };
  // Next week's Monday, as the editor computes it in local time.
  const nextMonday = (() => {
    const dow = new Date().getDay();
    return day((8 - dow) % 7 || 7);
  })();
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Mentions ${name}` }))
      .workspace.id;
    const target = (
      await api('page', {
        frontmatter: { title: `目標頁 ${name}`, workspaceId: home },
        markdown: 'Target.\n',
      })
    ).post;
    const note = (
      await api('page', {
        frontmatter: { title: `Mentions ${name}`, workspaceId: home },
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

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const open = async () => {
      await page.goto(
        `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
      );
      await page
        .locator('[data-yoopta-block-id] [data-slate-string]')
        .first()
        .waitFor();
    };
    await open();
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Start here.' });
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    const picker = page.getByRole('listbox', { name: '提及' });

    // @ offers dates first; typing narrows them.
    await page.keyboard.type(' 會議 @', { delay: 30 });
    await picker.waitFor();
    assert.deepEqual(
      (await picker.getByRole('option').allTextContents()).slice(0, 3),
      [`今天${day(0)}`, `明天${day(1)}`, `昨天${day(-1)}`]
    );
    await page.keyboard.type('明', { delay: 30 });
    await picker.getByRole('option', { name: /明天/ }).waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes(`會議 <Date value="${day(1)}" />`));
    await page
      .locator(`[data-date="${day(1)}"]`)
      .getByText('@明天')
      .waitFor();

    // Weekdays and pages.
    await page.keyboard.type('與 @下週一', { delay: 30 });
    await picker.getByRole('option', { name: /下週一/ }).waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes(`與 <Date value="${nextMonday}" />`));
    await page.keyboard.type('見 @目標', { delay: 30 });
    await picker
      .getByRole('option', { name: new RegExp(`目標頁 ${name}`) })
      .waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.includes(`見 [目標頁 ${name}](page:${target.id})`));

    // E-mail addresses and unmatched words never insert anything.
    await page.keyboard.type('寄 me@example.com', { delay: 30 });
    await delay(300);
    assert.equal(await page.locator('.cms-page-link-menu').count(), 0);
    await page.keyboard.type(' @zzzz', { delay: 30 });
    await delay(300);
    assert.equal(await picker.count(), 0);
    await page.keyboard.press('Enter');
    // The serializer may escape @ so GFM does not auto-link the address.
    await until((md) => /寄 me\\?@example\.com @zzzz\n/.test(md));

    // A date alone on a line stays a date after reload.
    await page.keyboard.type('@', { delay: 30 });
    await picker.waitFor();
    await page.keyboard.press('Enter');
    await until((md) => md.trimEnd().endsWith(`<Date value="${day(0)}" />`));
    await delay(500);
    await open();
    await page
      .locator(`[data-date="${day(0)}"]`)
      .getByText('@今天')
      .waitFor();
    assert.equal(await page.locator('[data-knowledge="source"]').count(), 0);

    // The preview shows absolute dates.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const [y, m, d] = day(1).split('-').map(Number);
    await preview
      .locator(`time.note-date[datetime="${day(1)}"]`)
      .getByText(`${y}年${m}月${d}日`)
      .waitFor();
    await preview.close();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: @ date and page mentions, weekday words, e-mail and unmatched text left alone, lone dates after reload and absolute dates in preview passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/mentions-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
