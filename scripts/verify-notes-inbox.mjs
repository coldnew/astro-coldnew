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
  await mkdtemp(path.join(os.tmpdir(), 'notes-inbox-'))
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
  const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const home = (await api('workspaces', { name: `Inbox ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Work ${name}`, workspaceId: home },
        markdown: 'Keep this.\n\nMove one.\n\nMove two.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const body = async (target = file) =>
      (await readFile(target, 'utf8')).replace(/^---\n[\s\S]*?\n---\n/, '');
    const until = async (check, label, target = file) => {
      for (let i = 0; ; i++) {
        const text = await body(target);
        if (check(text)) return text;
        if (i > 80) throw Error(`${label}:\n${text}`);
        await delay(100);
      }
    };
    const inboxPage = async () =>
      (await api('pages')).posts.find(
        (p) => p.workspaceId === home && p.frontmatter?.inbox === true
      );

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const block = (text) =>
      page.locator('[data-yoopta-block-id]').filter({ hasText: text }).first();
    await block('Keep this.').waitFor();
    await block('Keep this.').locator('[data-slate-string]').click();

    // ⌥⌘N captures without leaving the page.
    await page.keyboard.press(`${MOD}+Alt+KeyN`);
    const dialog = page.getByRole('dialog', { name: '快速記錄' });
    const input = dialog.getByRole('textbox', { name: '記錄內容' });
    await input.waitFor();
    await input.fill('買牛奶\n記得 {早上}');
    await input.press(`${MOD}+Enter`);
    await dialog.waitFor({ state: 'detached' });
    assert.equal(
      await page.evaluate(
        () => document.querySelector('[aria-label="筆記標題"]')?.value
      ),
      `Work ${name}`
    );
    let inbox = await inboxPage();
    for (let i = 0; !inbox; i++) {
      if (i > 80) throw Error('inbox not created');
      await delay(100);
      inbox = await inboxPage();
    }
    const inboxFile = path.join(pages, inbox.path);
    await until(
      (md) =>
        /^### \d{4}-\d{2}-\d{2} \d{2}:\d{2}\n\n買牛奶\n記得 \\\{早上\\\}\n$/.test(
          md
        ),
      'first capture',
      inboxFile
    );
    await page.locator('.cms-tree-page', { hasText: '收件匣' }).waitFor();

    // The sidebar button appends another entry.
    await page.getByRole('button', { name: '快速記錄' }).click();
    await input.fill('第二則');
    await dialog.getByRole('button', { name: '加入收件匣' }).click();
    await dialog.waitFor({ state: 'detached' });
    await until(
      (md) => md.trimEnd().endsWith('第二則') && md.includes('買牛奶'),
      'second capture',
      inboxFile
    );

    // Selected blocks move into a new child page; a link stays behind.
    const handle = page.getByRole('button', { name: '區塊選單' });
    const hover = async (text) => {
      const box = await block(text).boundingBox();
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await delay(300);
    };
    await hover('Move one.');
    await handle.click();
    await page.getByRole('menu', { name: '區塊操作' }).waitFor();
    await page.keyboard.press('Escape');
    await hover('Move two.');
    await handle.click({ modifiers: ['Shift'] });
    const bar = page.getByRole('group', { name: '已選取區塊' });
    await bar.getByText('已選取 2 個區塊').waitFor();
    await bar.getByRole('button', { name: '移成新頁面' }).click();
    let moved;
    for (let i = 0; !moved; i++) {
      moved = (await api('pages')).posts.find(
        (p) => p.title === 'Move one.' && p.workspaceId === home
      );
      if (i > 80) throw Error('page not created');
      if (!moved) await delay(100);
    }
    assert.equal(moved.parentId, note.id);
    assert.equal(
      await body(path.join(pages, moved.path)),
      'Move one.\n\nMove two.\n'
    );
    await until(
      (md) => md === `Keep this.\n\n[Move one.](page:${moved.id})\n`,
      'link left behind'
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: ⌥⌘N and the sidebar capture into one inbox page without leaving the page, and selected blocks move into a linked child page passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/inbox-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
