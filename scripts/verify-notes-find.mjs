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
  await mkdtemp(path.join(os.tmpdir(), 'notes-find-'))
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
    const home = (await api('workspaces', { name: `Find ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Find ${name}`, workspaceId: home },
        markdown:
          'Rust is fast. **Rust** and rust again.\n\n## Rust heading\n\n- rust item\n',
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
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const first = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Rust is fast.' });
    await first.waitFor();
    await first.click();

    // ⌘F opens the bar; matches cross bold text, headings and lists.
    await page.keyboard.press(`${MOD}+f`);
    const bar = page.getByRole('search', { name: '在此頁尋找' });
    const findInput = bar.getByRole('textbox', { name: '尋找' });
    await findInput.waitFor();
    assert.equal(
      await page.evaluate(() =>
        document.activeElement?.getAttribute('aria-label')
      ),
      '尋找'
    );
    await findInput.fill('rust');
    const count = bar.locator('.cms-find-count');
    await count.getByText('1／5').waitFor();
    const painted = () =>
      page.evaluate(
        () => globalThis.CSS?.highlights?.get('note-find')?.size ?? -1
      );
    assert.equal(await painted(), 5);
    await findInput.press('Enter');
    await count.getByText('2／5').waitFor();
    await findInput.press('Shift+Enter');
    await count.getByText('1／5').waitFor();
    await findInput.press('Shift+Enter');
    await count.getByText('5／5').waitFor();

    // ⌘⇧H shows replace; one replacement, then all.
    await page.keyboard.press(`${MOD}+Shift+h`);
    const replaceInput = bar.getByRole('textbox', { name: '取代為' });
    await replaceInput.waitFor();
    await findInput.press('Enter'); // back to the first match
    await count.getByText('1／5').waitFor();
    await replaceInput.fill('Go');
    await bar.getByRole('button', { name: '取代', exact: true }).click();
    await until((md) => md.startsWith('Go is fast.'));
    await count.getByText(/／4$/).waitFor();
    await bar.getByRole('button', { name: '全部取代' }).click();
    const replaced = await until((md) => !/rust/i.test(md));
    assert.equal(
      replaced,
      'Go is fast. **Go** and Go again.\n\n## Go heading\n\n- Go item\n'
    );
    await count.getByText('沒有結果').waitFor();

    // Escape closes and clears the highlights.
    await findInput.press('Escape');
    await bar.waitFor({ state: 'detached' });
    assert.equal(await painted(), -1);

    // A selection pre-fills the query.
    await page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'heading' })
      .dblclick();
    await page.keyboard.press(`${MOD}+f`);
    await findInput.waitFor();
    assert.equal(await findInput.inputValue(), 'heading');
    await count.getByText('1／1').waitFor();

    // Back in the text, Esc still closes the bar (and nothing else: the
    // text is unchanged), but not while the / menu is open there.
    const heading = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'heading' });
    await heading.click();
    await page.keyboard.press('End');
    await page.keyboard.press('Enter');
    await page.keyboard.type('/');
    const slash = page.locator('.cms-slash-menu');
    await slash.waitFor();
    await page.keyboard.press('Escape');
    await slash.waitFor({ state: 'detached' });
    assert.equal(await bar.count(), 1, 'Esc closed the / menu first');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Backspace');
    await page.keyboard.press('Escape');
    await bar.waitFor({ state: 'detached' });
    await until((md) => md.includes('## Go heading\n'));
    await page.keyboard.press(`${MOD}+f`);
    await findInput.waitFor();

    // Phone width: the bar fits.
    await page.setViewportSize({ width: 390, height: 844 });
    const box = await bar.boundingBox();
    assert(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: ⌘F find across marks/headings/lists, next/previous, highlights, ⌘⇧H replace one and all keeping formatting, Escape, selection prefill and mobile passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/find-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
