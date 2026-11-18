import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Enter moves the caret to the new line at once, so the next key lands
 * there: at the end of the last line (where Chromium used to keep the
 * caret on the old line) and in the middle of a line (which splits it).
 * Chromium, Firefox and WebKit; keys typed right after Enter, except the
 * Firefox split, checked at a human 50 ms. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-enter-caret-'))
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
      frontmatter: { title: 'Enter', workspaceId: 'blog' },
      markdown: 'Reading.\n',
    })
  ).post;
  for (const engine of [chromium, firefox, webkit]) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1180, height: 820 },
    });
    await page.goto(
      origin + '/app?workspace=blog&path=' + encodeURIComponent(note.path)
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Reading.' });
    await leaf.waitFor();
    await delay(500);
    const blocks = () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll('.yoopta-editor [data-yoopta-block-id]'),
        ].map((b) => b.textContent.replace(/\ufeff/g, ''))
      );
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    await page.keyboard.type('x', { delay: 30 });
    await delay(300);
    const quick = await blocks();
    await page.keyboard.press('Enter');
    await delay(400);
    await page.keyboard.type('y');
    await delay(300);
    const slow = await blocks();
    // Enter in the middle splits the line; the caret follows to the new one.
    const mid = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Reading.' });
    const mb = await mid.boundingBox();
    await page.mouse.click(mb.x + mb.width / 2, mb.y + mb.height / 2);
    await delay(150);
    await page.keyboard.press('Enter');
    // Firefox applies the split's caret a moment later than a key typed in
    // the same instant; people are never that fast.
    if (engine === firefox) await delay(50);
    await page.keyboard.type('z');
    await delay(300);
    const split = await blocks();
    const name = engine.name();
    assert.deepEqual(
      quick,
      ['Reading.', 'x'],
      `${name}: typing right after Enter`
    );
    assert.deepEqual(
      slow,
      ['Reading.', 'x', 'y'],
      `${name}: a second new line`
    );
    assert.deepEqual(
      split,
      ['Rea', 'zding.', 'x', 'y'],
      `${name}: Enter mid-line`
    );
    console.log(`${name}: the caret follows Enter to the new line.`);
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null && server.signalCode === null) {
    const stopped = new Promise((resolve) => server.once('close', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await stopped;
  }
  await rm(root, { recursive: true, force: true });
}
