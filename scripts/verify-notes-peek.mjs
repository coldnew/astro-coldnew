import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-peek-'))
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
    const home = (await api('workspaces', { name: `Peek ${name}` })).workspace
      .id;
    const target = (
      await api('page', {
        frontmatter: {
          title: `Linked page ${name}`,
          workspaceId: home,
          icon: '🔗',
        },
        markdown: 'Peek body text.\n',
      })
    ).post;
    const source = (
      await api('page', {
        frontmatter: { title: `Source ${name}`, workspaceId: home },
        markdown: `See [the link](page:${target.id}) here.\n`,
      })
    ).post;

    browser = withoutServiceWorker(await engine.launch());
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=${home}&path=${encodeURIComponent(source.path)}`
    );
    const link = page.locator('.yoopta-editor a[data-element-type="link"]');
    await link.waitFor();
    const title = () =>
      page.evaluate(
        () => document.querySelector('[aria-label="筆記標題"]')?.value
      );

    // A plain click keeps editing here.
    await link.click();
    await delay(300);
    assert.equal(await title(), `Source ${name}`);

    // ⌥-click peeks at the side; the current page stays.
    await link.click({ modifiers: ['Alt'] });
    const peek = page.getByRole('complementary', {
      name: `側邊預覽：Linked page ${name}`,
    });
    await peek.waitFor();
    await peek.frameLocator('iframe').getByText('Peek body text.').waitFor();
    assert.equal(await title(), `Source ${name}`);
    assert.equal(
      await peek
        .getByRole('link', { name: '在新分頁開啟' })
        .getAttribute('href'),
      `/app?workspace=${home}&path=${encodeURIComponent(target.path).replaceAll('%2F', '%2F')}`
    );
    await page.keyboard.press('Escape');
    await peek.waitFor({ state: 'detached' });

    // Open in the main view from the peek, then ⌘-click from the source.
    await link.click({ modifiers: ['Alt'] });
    await peek.getByRole('button', { name: '在主畫面開啟' }).click();
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Linked page ${name}`
    );
    await page.goBack();
    await link.waitFor();
    await link.click({
      modifiers: [process.platform === 'darwin' ? 'Meta' : 'Control'],
    });
    await page.waitForFunction(
      (t) => document.querySelector('[aria-label="筆記標題"]')?.value === t,
      `Linked page ${name}`
    );
    assert.equal(context.pages().length, 1, 'no new browser tab');

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: plain click edits, ⌥-click side peek with preview, Escape, open in main view, ⌘-click opens the page in the app passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/peek-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
