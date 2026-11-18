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
 * Enter in real browsers: empty lines always make a new line, an empty last
 * line in a callout leaves it, and Enter in a toggle title starts its body.
 * Temporary workspace only.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-enter-'))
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
      viewport: { width: 1280, height: 900 },
    });
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    const open = async (title, markdown) => {
      const note = (
        await api('page', {
          frontmatter: { title: `${title} ${name}`, workspaceId: 'blog' },
          markdown,
        })
      ).post;
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
      );
      await page.locator('[data-slate-string]').first().waitFor();
      await delay(400);
      return async (check) => {
        for (let i = 0; ; i++) {
          const text = (await api(`page?id=${note.id}`)).post.markdown;
          if (check(text)) return text;
          if (i > 150) throw new Error(text);
          await delay(100);
        }
      };
    };
    /** Puts the caret at the end of the leaf holding exactly `text`. */
    const caretAfter = async (text) => {
      await page
        .locator('[data-slate-string]')
        .filter({ hasText: text })
        .first()
        .click();
      await page.evaluate((text) => {
        const leaf = [...document.querySelectorAll('[data-slate-string]')].find(
          (item) => item.textContent === text
        );
        const node = leaf.firstChild;
        getSelection().setBaseAndExtent(node, node.length, node, node.length);
      }, text);
      await delay(200);
    };
    const press = async (key, times = 1) => {
      for (let i = 0; i < times; i++) {
        await page.keyboard.press(key);
        await delay(250);
      }
    };

    // Plain paragraphs: Enter on an empty line keeps making lines.
    let disk = await open('段落', '第一行\n');
    await caretAfter('第一行');
    await press('Enter', 3);
    await page.keyboard.type('第四行');
    let text = await disk((t) => t.includes('第四行'));
    assert(text.indexOf('第一行') < text.indexOf('第四行'));
    // The two empty lines between them are kept and come back on reload.
    assert.match(text, /第一行\n\n<br \/>\n\n<br \/>\n\n第四行/);
    await page.reload();
    await page.locator('[data-slate-string]').first().waitFor();
    const paragraphs = () =>
      page.evaluate(() =>
        [
          ...document.querySelectorAll('.yoopta-editor [data-yoopta-block-id]'),
        ].map((el) => el.innerText.replace(/[\uFEFF\n]/g, '').trim())
      );
    assert.deepEqual((await paragraphs()).slice(0, 4), [
      '第一行',
      '',
      '',
      '第四行',
    ]);

    // Callout: Enter adds a line inside; Enter on the empty last line leaves.
    disk = await open('提示', '> [!NOTE]\n> 提示一\n\n結尾\n');
    await caretAfter('提示一');
    await press('Enter');
    await page.keyboard.type('提示二');
    await press('Enter', 2);
    await page.keyboard.type('提示之後');
    text = await disk((t) => t.includes('提示之後'));
    assert.match(text, /> 提示一\n>\s*\n?> 提示二\n\n提示之後\n\n結尾/);
    // An empty line in the middle of the callout is kept as `> <br />`.
    await caretAfter('提示一');
    await press('Enter');
    text = await disk((t) => t.includes('<br />'));
    assert.match(text, /> 提示一\n>\n> <br \/>\n>\n> 提示二\n/);
    await page.reload();
    // Still a visual callout, not raw MDX source.
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '提示二' })
      .waitFor();

    // Toggle: Enter in the title starts the body instead of a second title.
    disk = await open(
      '摺疊',
      '<details>\n<summary>標題</summary>\n\n內文\n\n</details>\n'
    );
    await caretAfter('標題');
    await press('Enter');
    await page.keyboard.type('第一句');
    text = await disk((t) => t.includes('第一句'));
    assert.equal(text.match(/<summary>/g).length, 1);
    assert(text.indexOf('<summary>標題</summary>') < text.indexOf('第一句'));
    assert(text.indexOf('第一句') < text.indexOf('內文'));
    // An empty last line in the toggle leaves it too.
    await caretAfter('內文');
    await press('Enter', 2);
    await page.keyboard.type('摺疊之後');
    text = await disk((t) => t.includes('摺疊之後'));
    assert(text.indexOf('</details>') < text.indexOf('摺疊之後'));

    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: Enter on empty lines adds lines; callout and toggle add lines inside and leave on an empty last line; toggle title Enter starts the body; empty lines (also inside a callout) survive reload.`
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
