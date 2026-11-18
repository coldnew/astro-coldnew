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
  await mkdtemp(path.join(os.tmpdir(), 'notes-history-browser-'))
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
  const long = Array.from(
    { length: 80 },
    (_, i) => `Paragraph ${i + 1} keeps the page tall enough to scroll.`
  ).join('\n\n');

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `History ${name}` }))
      .workspace.id;
    const other = (await api('workspaces', { name: `Other ${name}` })).workspace
      .id;
    const create = async (title, markdown, workspaceId = workspace) =>
      (
        await api('page', {
          frontmatter: { title, workspaceId },
          markdown,
        })
      ).post;
    const a = await create('Alpha Page', `${long}\n`);
    const b = await create('Beta Page', 'Beta body.\n');
    const c = await create('Gamma Page', 'Gamma body.\n');
    const d = await create('Delta Page', 'Delta body.\n', other);
    const before = (await api('pages')).posts.map((p) => [p.id, p.revision]);

    for (const width of [1440, 390]) {
      browser = withoutServiceWorker(await engine.launch());
      const page = await browser.newPage({
        viewport: { width, height: 900 },
      });
      const errors = [];
      page.on('pageerror', (e) => errors.push(e.message));
      const title = page.getByRole('textbox', {
        name: '筆記標題',
        exact: true,
      });
      const showing = async (expected) => {
        await page.waitForFunction(
          (value) =>
            document.querySelector('[aria-label="筆記標題"]')?.value === value,
          expected
        );
      };
      const open = async (target) => {
        if (width < 900) {
          await page.getByRole('button', { name: '開啟筆記側欄' }).click();
        }
        await page
          .getByRole('navigation', { name: '筆記頁面' })
          .getByRole('button', { name: target, exact: true })
          .click();
        await showing(target);
      };
      const urlPath = () => new URL(page.url()).searchParams.get('path') ?? '';

      await page.goto(
        `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(a.path)}`
      );
      await showing('Alpha Page');
      await page
        .locator('[data-slate-string]')
        .filter({
          hasText: 'Paragraph 80 keeps the page tall enough to scroll.',
        })
        .waitFor();
      const startLength = await page.evaluate(() => history.length);
      await page.evaluate(() => window.scrollTo(0, 700));
      await page.waitForFunction(() => Math.abs(window.scrollY - 700) < 4);
      // Below 600px the sticky top bar gains a status row while a page opens
      // and the browser's scroll anchoring moves the page by that row. Observe
      // the position the page is really left at instead of assuming 700.
      const topbarHeight = () =>
        document.querySelector('.cms-topbar').getBoundingClientRect().height;
      const topbarBefore = await page.evaluate(topbarHeight);
      await page.evaluate(() => {
        const push = history.pushState;
        history.pushState = function (...args) {
          window.__left ??= {
            scrollY: window.scrollY,
            topbar: document
              .querySelector('.cms-topbar')
              .getBoundingClientRect().height,
          };
          return push.apply(this, args);
        };
      });
      await open('Beta Page');
      const left = await page.evaluate(() => window.__left);
      assert(
        Math.abs(left.scrollY - 700 - (left.topbar - topbarBefore)) < 4,
        `left at 700 plus only the top bar growth: ${JSON.stringify(left)}`
      );
      if (width >= 900) assert(Math.abs(left.scrollY - 700) < 4);
      assert.equal(await page.evaluate(() => window.scrollY), 0);
      // Source mode is remembered for this entry only.
      await page.getByRole('button', { name: 'MDX 原始碼' }).first().click();
      await open('Gamma Page');
      assert.equal(
        await page.evaluate(() => history.length),
        startLength + 2,
        'each opened page adds one history entry'
      );

      await page.goBack();
      await showing('Beta Page');
      assert.equal(urlPath(), b.path);
      await page.waitForFunction(
        () =>
          document
            .querySelector('[title="MDX 原始碼"]')
            ?.getAttribute('aria-pressed') === 'true'
      );
      await page.goBack();
      await showing('Alpha Page');
      assert.equal(urlPath(), a.path);
      // Compare the content position (scroll minus the sticky top bar). Below
      // 600px the bar grows by a status row while a page opens: Firefox lands
      // on the same content, Chromium keeps the raw scroll and so returns that
      // one row lower. Known drift, tracked in docs/tasks.md; nothing beyond
      // that row is accepted, and wider layouts must match exactly.
      await page.waitForFunction(
        ([expected, row]) => {
          const content =
            window.scrollY -
            document.querySelector('.cms-topbar').getBoundingClientRect()
              .height;
          return content > expected - 4 && content < expected + row + 4;
        },
        [left.scrollY - left.topbar, left.topbar - topbarBefore]
      );
      await page.goForward();
      await showing('Beta Page');
      await page.goForward();
      await showing('Gamma Page');

      // Workspace switches are entries too, and Back restores the workspace.
      if (width < 900)
        await page.getByRole('button', { name: '開啟筆記側欄' }).click();
      await page
        .getByRole('combobox', { name: '切換工作區' })
        .selectOption(other);
      await page.getByRole('heading', { name: `Other ${name}` }).waitFor();
      assert.equal(new URL(page.url()).searchParams.get('workspace'), other);
      await open('Delta Page');
      assert.equal(urlPath(), d.path);
      await page.goBack();
      await page.getByRole('heading', { name: `Other ${name}` }).waitFor();
      await page.goBack();
      await showing('Gamma Page');
      assert.equal(
        new URL(page.url()).searchParams.get('workspace'),
        workspace
      );

      // Unsaved text is not dropped: refusing the prompt keeps the page and URL.
      await title.fill('Gamma Page draft');
      let prompted = 0;
      page.once('dialog', (dialog) => {
        prompted++;
        void dialog.dismiss();
      });
      await page.goBack();
      await delay(200);
      assert.equal(prompted, 1);
      assert.equal(await title.inputValue(), 'Gamma Page draft');
      assert.equal(urlPath(), c.path);
      await page.waitForFunction(
        () => !document.body.textContent?.includes('儲存中')
      );
      await title.fill('Gamma Page');
      for (let i = 0; ; i++) {
        const saved = (await api('pages')).posts.find((p) => p.id === c.id);
        if (
          saved.title === 'Gamma Page' &&
          !(await page.evaluate(() =>
            document.body.textContent?.includes('儲存中')
          ))
        )
          break;
        if (i > 80) throw Error('Autosave did not settle');
        await delay(100);
      }
      await delay(1200);

      // A late response for an earlier Back must not replace a newer one.
      await page.route(
        (url) =>
          url.pathname === '/api/workspace/page' &&
          url.searchParams.get('path') === b.path,
        async (route) => {
          await delay(900);
          await route.continue();
        }
      );
      await page.goBack();
      await page.goBack();
      await showing('Alpha Page');
      await delay(1200);
      assert.equal(await title.inputValue(), 'Alpha Page');
      assert.equal(urlPath(), a.path);
      await page.unroute('**/*');

      // Home lists recently opened pages separately from recently edited ones.
      await page.goto(`${origin}/app?workspace=${workspace}`);
      const recent = page
        .getByRole('heading', { name: '最近開啟' })
        .locator('xpath=following-sibling::div[1]');
      await recent.getByRole('button', { name: /Alpha Page/ }).waitFor();
      await recent.getByRole('button', { name: /Gamma Page/ }).click();
      await showing('Gamma Page');
      await page.goBack();
      await page.getByRole('heading', { name: '最近開啟' }).waitFor();

      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth
      );
      assert(overflow <= 1, `horizontal overflow ${overflow}px`);
      assert.deepEqual(errors, []);
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({
        path: `agent-screenshots/notes-history-${name}-${width}.png`,
      });
      await browser.close();
      browser = null;
    }
    const after = new Map(
      (await api('pages')).posts.map((p) => [p.id, p.revision])
    );
    for (const [id, revision] of before)
      if (id !== c.id) assert.equal(after.get(id), revision, `${id} changed`);
    console.log(
      `${name}: page/workspace back-forward, scroll and mode restore, unsaved prompt, late-response race and recently opened passed at 1440/390px.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/notes-history-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
