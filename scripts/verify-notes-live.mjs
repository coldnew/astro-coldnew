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
  await mkdtemp(path.join(os.tmpdir(), 'notes-live-'))
);
let server, browser;
const terminateServer = async () => {
  if (!server) return;
  const exited =
    server.exitCode === null
      ? new Promise((resolve) => server.once('exit', resolve))
      : Promise.resolve();
  try {
    process.kill(-server.pid, 'SIGTERM');
  } catch (error) {
    if (error.code !== 'ESRCH') throw error;
  }
  await exited;
};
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
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_HOST: '127.0.0.1',
        NOTES_PORT: String(port),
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
    const home = (await api('workspaces', { name: `Live ${name}` })).workspace
      .id;
    const note = (
      await api('page', {
        frontmatter: { title: `Live ${name}`, workspaceId: home },
        markdown: 'Original body.\n',
      })
    ).post;
    const file = path.join(pages, note.path);
    const external = async (body) => {
      const raw = await readFile(file, 'utf8');
      await writeFile(file, raw.replace(/\n---\n[\s\S]*$/, `\n---\n${body}\n`));
    };

    browser = await engine.launch();
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('dialog', (dialog) => void dialog.accept());
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(note.path)}`
    );
    const body = page.locator('[data-yoopta-block-id] [data-slate-string]');
    await body.filter({ hasText: 'Original body.' }).waitFor();
    // Same document, no navigation: a marker survives live reloads.
    await page.evaluate(() => {
      window.__live = 1;
    });
    const status = page.locator('.cms-save-status');

    // 1. A clean page follows an edit made outside the app (e.g. git pull).
    await external('Changed by git pull.');
    await body.filter({ hasText: 'Changed by git pull.' }).waitFor();
    await page
      .locator('.cms-operation-status')
      .getByText('已載入磁碟上的新版本')
      .waitFor();
    assert.equal(await page.evaluate(() => window.__live), 1);
    assert.equal(
      new URL(page.url()).searchParams.get('path'),
      note.path,
      'URL stays on the page'
    );

    // 2. New files appear in the page tree without reloading.
    await writeFile(
      path.join(pages, home, `Outside ${name}.mdx`),
      `---\ntitle: Outside ${name}\nworkspaceId: ${home}\n---\nHi\n`
    );
    await page
      .locator('.cms-tree-page', { hasText: `Outside ${name}` })
      .waitFor();

    // 3. Our own autosave does not reload or warn.
    await body.first().click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
    );
    await page.keyboard.type(' Mine.');
    for (let i = 0; !(await readFile(file, 'utf8')).includes('Mine.'); i++) {
      if (i > 80) throw Error('autosave not observed');
      await delay(100);
    }
    await delay(800);
    assert.equal(await page.locator('.cms-error').count(), 0);
    assert.equal(
      await page.getByText('已載入磁碟上的新版本', { exact: true }).count(),
      0
    );
    assert.equal(await status.getAttribute('data-state'), 'saved');
    await page.keyboard.type(' Still typing.');
    await body.filter({ hasText: 'Mine. Still typing.' }).waitFor();
    for (
      let i = 0;
      !(await readFile(file, 'utf8')).includes('Still typing.');
      i++
    ) {
      if (i > 80) throw Error('second autosave not observed');
      await delay(100);
    }

    await page.locator('.cms-save-status[data-state="saved"]').waitFor();

    // A second event stream witnesses the external change before releasing the save.
    await page.evaluate(async () => {
      window.__observedChanges = [];
      const events = new EventSource('/api/workspace/events');
      window.__changeObserver = events;
      events.addEventListener('change', (event) =>
        window.__observedChanges.push(...JSON.parse(event.data))
      );
      await new Promise((resolve) =>
        events.addEventListener('open', resolve, { once: true })
      );
    });
    const pendingExternal = async (withNewerEdit) => {
      let release, committed;
      const gate = new Promise((resolve) => {
        release = resolve;
      });
      const written = new Promise((resolve) => {
        committed = resolve;
      });
      let acknowledged;
      const hold = async (route) => {
        if (route.request().method() !== 'POST') return route.continue();
        const response = await route.fetch();
        acknowledged = (await response.json()).post;
        committed();
        await gate;
        await route.fulfill({ response });
      };
      await page.route('**/api/workspace/save', hold);
      await body.first().click();
      await page.keyboard.press(
        process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
      );
      await page.keyboard.type(' Waiting for confirmation.');
      await written;
      if (withNewerEdit)
        await page.keyboard.type(' Newer local words must remain.');
      const remote = withNewerEdit
        ? 'External change with newer local text.'
        : 'External change before acknowledgement.';
      await page.evaluate(() => {
        window.__observedChanges = [];
      });
      await external(remote);
      await page.waitForFunction(
        ({ path, revision }) =>
          window.__observedChanges.some(
            (change) =>
              change.type === 'page' &&
              change.path === path &&
              change.revision !== revision &&
              change.revision !== null
          ),
        { path: note.path, revision: acknowledged.revision }
      );
      await delay(200);
      release();
      if (withNewerEdit) {
        await page
          .locator('.cms-error')
          .getByText('此頁已在其他地方修改')
          .waitFor();
        await body
          .filter({ hasText: 'Newer local words must remain.' })
          .waitFor();
        await delay(1200);
        assert((await readFile(file, 'utf8')).endsWith(`${remote}\n`));
      } else {
        await body.filter({ hasText: remote }).waitFor();
        await page.locator('.cms-save-status[data-state="saved"]').waitFor();
      }
      await page.unroute('**/api/workspace/save', hold);
    };
    await pendingExternal(false);
    await pendingExternal(true);
    await page.evaluate(() => window.__changeObserver.close());
    await page.getByRole('button', { name: '重新載入磁碟版本' }).click();
    await body
      .filter({ hasText: 'External change with newer local text.' })
      .waitFor();
    await body.first().click();
    await page.keyboard.press(
      process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
    );

    // 4. Unsaved edits are never overwritten: the page becomes a conflict.
    await page.keyboard.type(' Unsaved words.');
    await external('Changed while typing.');
    await page
      .locator('.cms-error')
      .getByText('此頁已在其他地方修改')
      .waitFor();
    await body.filter({ hasText: 'Unsaved words.' }).waitFor();
    await delay(1500);
    assert.match(await readFile(file, 'utf8'), /Changed while typing\.\n$/);
    await page.getByRole('button', { name: '重新載入磁碟版本' }).click();
    await body.filter({ hasText: 'Changed while typing.' }).waitFor();

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: clean reload, new files, own saves, deferred external changes during acknowledgement, and preservation of newer local edits passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/live-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await terminateServer();
  await rm(root, { recursive: true, force: true });
}
