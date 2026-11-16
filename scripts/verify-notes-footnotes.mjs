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

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-footnotes-'))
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
    const home = (await api('workspaces', { name: `Notes ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Footnotes ${name}`, workspaceId: home },
        markdown: 'Claim here.\n\nSecond claim.\n',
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

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const caretAtEnd = async (text) => {
      const leaf = page
        .locator('[data-yoopta-block-id] [data-slate-string]')
        .filter({ hasText: text })
        .first();
      await leaf.waitFor();
      await leaf.click();
      await leaf.evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        range.collapse(false);
        const selection = getSelection();
        selection.removeAllRanges();
        selection.addRange(range);
        document.dispatchEvent(new Event('selectionchange'));
      });
      await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    };
    const footnote = async (text) => {
      await page.keyboard.type('/footnote', { delay: 40 });
      await page
        .locator('.cms-slash-menu')
        .filter({ hasText: '在游標處加入註腳' })
        .waitFor();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() =>
        document.activeElement
          ?.closest?.('[data-yoopta-block-id]')
          ?.querySelector('.note-footnote')
      );
      await page.keyboard.type(text, { delay: 20 });
    };

    // /註腳 inserts [^1] at the caret and moves to its note at the end.
    await caretAtEnd('Claim here.');
    await footnote('First source');
    await until(
      (md) => md === 'Claim here.[^1]\n\nSecond claim.\n\n[^1]: First source\n',
      'first footnote'
    );
    await caretAtEnd('Second claim.');
    await footnote('Second **bold** source');
    const both = await until((md) => md.includes('[^2]: '), 'second footnote');
    assert.match(
      both,
      /^Claim here\.\[\^1\]\n\nSecond claim\.\[\^2\]\n\n\[\^1\]: First source\n\n\[\^2\]: Second/
    );

    // The reference shows its note on hover.
    const ref = page.locator('.note-footnote-ref[data-footnote="1"]');
    assert.equal(await ref.getAttribute('title'), 'First source');

    // Reload keeps everything visual (no raw source blocks).
    await page.reload();
    await page.locator('.note-footnote').first().waitFor();
    assert.equal(await page.locator('.note-footnote').count(), 2);
    assert.equal(await page.locator('[data-knowledge="source"]').count(), 0);

    // The preview renders GFM footnotes.
    const preview = await browser.newPage();
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await preview
      .locator('[data-footnotes] li', { hasText: 'First source' })
      .waitFor();
    await preview.close();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /註腳 inserts numbered references and notes at the end, hover text, reload stays visual and preview footnotes passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/footnotes-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
