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
  await mkdtemp(path.join(os.tmpdir(), 'notes-dnd-'))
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
    const home = (await api('workspaces', { name: `Dnd ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Dnd ${name}`, workspaceId: home },
        markdown:
          'Alpha block.\n\nBravo block.\n\nCharlie block.\n\nDelta block.\n',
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
    const order = (md) =>
      ['Alpha', 'Bravo', 'Charlie', 'Delta'].sort(
        (a, b) => md.indexOf(a) - md.indexOf(b)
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
    await block('Delta block.').waitFor();
    const handle = page.getByRole('button', { name: '區塊選單' });
    const hover = async (text) => {
      const box = await block(text).boundingBox();
      await page.mouse.move(box.x + 40, box.y + box.height / 2);
      await delay(300);
      return box;
    };
    const drag = async (text, target, below = false) => {
      await hover(text);
      const from = await handle.boundingBox();
      const to = await block(target).boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      const y = below ? to.y + to.height - 3 : to.y + 3;
      await page.mouse.move(from.x + from.width / 2, from.y + 12, { steps: 4 });
      await page.mouse.move(to.x + 60, y, { steps: 16 });
      await delay(150);
      await page.mouse.up();
    };

    // Drag Charlie above Alpha.
    await drag('Charlie block.', 'Alpha block.');
    await until(
      (md) => order(md).join() === 'Charlie,Alpha,Bravo,Delta',
      'single drag'
    );
    assert.equal(
      await body(),
      'Charlie block.\n\nAlpha block.\n\nBravo block.\n\nDelta block.\n'
    );

    // A plain click on the handle still opens the block menu.
    const menu = page.getByRole('menu', { name: '區塊操作' });
    await hover('Alpha block.');
    await handle.click();
    await menu.waitFor();
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'detached' });

    // Shift+click selects a second block; the bar acts on both.
    await hover('Bravo block.');
    await handle.click({ modifiers: ['Shift'] });
    const bar = page.getByRole('group', { name: '已選取區塊' });
    await bar.getByText('已選取 2 個區塊').waitFor();
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => {
        window.__copied = text;
      };
    });
    await bar.getByRole('button', { name: '複製為 MDX' }).click();
    assert.equal(
      await page.evaluate(() => window.__copied),
      'Alpha block.\n\nBravo block.'
    );
    await bar
      .getByRole('combobox', { name: '所選區塊的文字顏色' })
      .selectOption('red');
    await until((md) =>
      md.includes(
        '<Mark color="red">Alpha block.</Mark>\n\n<Mark color="red">Bravo block.</Mark>'
      )
    );
    await bar
      .getByRole('combobox', { name: '轉換所選區塊' })
      .selectOption('HeadingTwo');
    const converted = await until(
      (md) =>
        md.includes('## <Mark color="red">Alpha block.</Mark>') &&
        md.includes('## <Mark color="red">Bravo block.</Mark>'),
      'turn into'
    );
    assert(converted.startsWith('Charlie block.'), converted);

    // Phone width: the bar fits.
    await page.setViewportSize({ width: 390, height: 844 });
    if (await bar.count()) {
      const box = await bar.boundingBox();
      assert(box.x >= 0 && box.x + box.width <= 390, JSON.stringify(box));
    }
    await page.setViewportSize({ width: 1280, height: 900 });

    assert.deepEqual(errors, []);
    await page.screenshot({ path: `agent-screenshots/dnd-${name}.png` });
    await browser.close();
    browser = null;
    console.log(
      `${name}: drag a block by its handle, click still opens the menu, Shift+click selection, copy as MDX, color and turn into for selected blocks passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/dnd-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
