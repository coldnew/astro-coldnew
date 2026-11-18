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
  await mkdtemp(path.join(os.tmpdir(), 'notes-math-'))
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
    const note = (
      await api('page', {
        frontmatter: { title: `Math ${name}`, workspaceId: 'blog' },
        markdown: 'Circle area $$\\pi r^2$$ costs NT $300 + $5.\n',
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
      .filter({ hasText: 'Circle area' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const node = window.getSelection()?.anchorNode;
      const element = node instanceof Element ? node : node?.parentElement;
      return !element
        ?.closest('[data-yoopta-block-id]')
        ?.textContent?.replace(/\uFEFF/g, '');
    });
    await page.keyboard.type('/公式', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: 'LaTeX 數學公式' })
      .waitFor();
    await page.keyboard.press('Enter');
    await until(
      (md) => md.endsWith('\n\n```math\nE = mc^2\n```\n'),
      'math block inserted'
    );
    const preview = page.getByRole('img', { name: '公式預覽' });
    await preview.locator('math msup').waitFor();

    // Editing the TeX updates the MDX and the live preview.
    const code = page.getByLabel('程式碼內容');
    await code.click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+End' : 'Control+End'
    );
    await page.keyboard.type(' + \\frac{1}{2}', { delay: 30 });
    await until(
      (md) => md.includes('```math\nE = mc^2 + \\frac{1}{2}\n```'),
      'math edited'
    );
    await preview.locator('math mfrac').waitFor();
    // The paragraph's $$…$$ and its prices are unchanged text in the MDX.
    assert(
      (await body()).startsWith('Circle area $$\\pi r^2$$ costs NT $300 + $5.')
    );

    // The private preview renders both as MathML; single $ stays text.
    const shown = await browser.newPage();
    await shown.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    await shown.locator('span.math-inline math mi', { hasText: 'π' }).waitFor();
    await shown.locator('div.math-display math mfrac').waitFor();
    assert(
      (await shown.locator('main, body').first().innerText()).includes(
        'costs NT $300 + $5.'
      )
    );
    await shown.close();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /公式 inserts a math block with a live MathML preview, TeX edits saved, $$…$$ inline and display math in preview, prices with $ untouched passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/math-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
