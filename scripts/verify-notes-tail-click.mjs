import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

/**
 * Clicking the empty space below the last block starts a new line at the
 * end (like Notion), even when the note ends with a callout or is long;
 * an empty last line is reused instead of piling up. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-tail-'))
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

  for (const engine of [chromium, firefox].filter((e) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(e.name())
  )) {
    const name = engine.name();
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const paragraphs = Array.from({ length: 30 }, (_, i) => `第 ${i + 1} 段。`);
    const note = (
      await api('page', {
        frontmatter: { title: `結尾 ${name}`, workspaceId: 'blog' },
        markdown: `${paragraphs.join('\n\n')}\n\n> [!NOTE]\n> 最後的提示。\n`,
      })
    ).post;
    const disk = async (check) => {
      for (let i = 0; ; i++) {
        const text = (await api(`page?id=${note.id}`)).post.markdown;
        if (check(text)) return text;
        if (i > 150) throw new Error(text);
        await delay(100);
      }
    };
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const blocks = page.locator('.yoopta-editor [data-yoopta-block-id]');
    await page.getByText('最後的提示。').waitFor();
    const count = await blocks.count();
    // Click just below the last block of a long note.
    const below = async () => {
      const last = blocks.last();
      await last.scrollIntoViewIfNeeded();
      const box = await last.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height + 40);
      // The caret sits in the (new) last block, which is an empty line.
      await page.waitForFunction(() => {
        const all = document.querySelectorAll(
          '.yoopta-editor [data-yoopta-block-id]'
        );
        const anchor = window.getSelection()?.anchorNode;
        const host = anchor instanceof Element ? anchor : anchor?.parentElement;
        const last = all[all.length - 1];
        return (
          host?.closest('[data-yoopta-block-id]') === last &&
          last.textContent.trim() === ''
        );
      });
      // Yoopta settles the DOM caret one frame later.
      await delay(150);
    };
    await below();
    await page.waitForFunction(
      (n) =>
        document.querySelectorAll('.yoopta-editor [data-yoopta-block-id]')
          .length === n,
      count + 1
    );
    await page.keyboard.type('結尾一');
    let markdown = await disk((text) => text.includes('結尾一'));
    assert(markdown.indexOf('最後的提示。') < markdown.indexOf('結尾一'));

    // Again after text: one more line.
    await below();
    await page.keyboard.type('結尾二');
    markdown = await disk((text) => text.includes('結尾二'));
    assert(markdown.indexOf('結尾一') < markdown.indexOf('結尾二'));
    assert.equal(await blocks.count(), count + 2);

    // An empty last line is reused, not doubled.
    await below();
    assert.equal(await blocks.count(), count + 3);
    await below();
    assert.equal(await blocks.count(), count + 3);
    await page.keyboard.type('結尾三');
    markdown = await disk((text) => text.includes('結尾三'));
    assert(markdown.indexOf('結尾二') < markdown.indexOf('結尾三'));

    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: clicking below the last block starts a line at the end of a long note ending in a callout; an empty last line is reused.`
    );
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
