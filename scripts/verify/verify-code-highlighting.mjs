import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-highlight-'));
const markdown = [
  '## Highlight fixtures',
  '',
  '```clojure',
  '(def x ["(" ; ] ignored',
  ' 42]) ; TODO: check',
  '```',
  '',
  '```console',
  'root@host:/tmp # echo ok',
  '```',
  '',
  '```tree blue="1" green="2"',
  '.',
  '└── lib',
  '```',
  '',
  '```u',
  'Name: "test"',
  '```',
  '',
].join('\n');
let server;
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_PORT: String(port),
        NOTES_HOST: '127.0.0.1',
      },
      stdio: 'pipe',
    }
  );
  let logs = '';
  server.stderr.on('data', (data) => {
    logs = (logs + data).slice(-4000);
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const response = await fetch(`${origin}/api/workspace/page`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: 'highlight.mdx',
      frontmatter: { title: 'Highlight fixture', workspaceId: 'personal' },
      markdown,
    }),
  });
  assert(response.ok, await response.clone().text());
  const note = (await response.json()).post;
  for (const [name, engine] of [
    ['chromium', chromium],
    ['firefox', firefox],
  ]) {
    const browser = withoutServiceWorker(await engine.launch());
    try {
      const context = await browser.newContext();
      await context.addInitScript(() => {
        Object.defineProperty(navigator, 'clipboard', {
          value: {
            writeText: async (text) => {
              window.copiedCode = text;
            },
          },
        });
      });
      const page = await context.newPage();
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
      await page.locator('[data-code-kind="tree-green"]').waitFor();
      const firstCode = page.locator('pre code').first();
      assert.equal(
        await firstCode.textContent(),
        '(def x ["(" ; ] ignored\n 42]) ; TODO: check\n'
      );
      const semantic = page.locator('[data-code-kind="bracket-0"]').first();
      const light = await semantic.evaluate((el) => getComputedStyle(el).color);
      await page.evaluate(() => document.documentElement.classList.add('dark'));
      const dark = await semantic.evaluate((el) => getComputedStyle(el).color);
      assert.notEqual(light, dark);
      assert.equal(
        await page
          .locator('figure.shiki')
          .first()
          .evaluate((el) => getComputedStyle(el).backgroundColor),
        'rgb(36, 41, 46)'
      );
      for (const width of [390, 768, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          `${name}: overflow ${width}`
        );
      }
      await page.locator('[aria-label="Copy Text"]').first().click();
      assert.equal(
        await page.evaluate(() => window.copiedCode),
        await firstCode.innerText()
      );
      await page.screenshot({
        path: `agent-screenshots/highlight-preview-${name}.png`,
      });
      await page.goto(`${origin}/app?workspace=personal&path=highlight.mdx`);
      await page.locator('.yoopta-editor').waitFor();
      await page.locator('[data-code-kind="tree-green"]').waitFor();
      await page.locator('[data-code-kind="prompt-user"]').waitFor();
      await page.locator('[data-code-kind="bracket-0"]').first().waitFor();
      for (const width of [390, 1440]) {
        await page.setViewportSize({ width, height: 1000 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          ),
          `${name}: editor overflow ${width}`
        );
      }
      await page.screenshot({
        path: `agent-screenshots/highlight-editor-${name}.png`,
      });
      const editorCode = await page
        .locator('textarea[aria-label="程式碼內容"]')
        .first()
        .inputValue();
      await page.locator('button[aria-label="複製程式碼"]').first().click();
      assert.equal(await page.evaluate(() => window.copiedCode), editorCode);
      if (process.env.STATIC_ORIGIN) {
        await page.goto(
          `${process.env.STATIC_ORIGIN}/blog/${encodeURIComponent('使用-clojurescript-來寫-nodejs-程式')}/`
        );
        const staticToken = page
          .locator('[data-code-kind="bracket-0"]')
          .first();
        await staticToken.waitFor();
        const staticLight = await staticToken.evaluate(
          (el) => getComputedStyle(el).color
        );
        await page.evaluate(() =>
          document.documentElement.classList.add('dark')
        );
        assert.notEqual(
          await staticToken.evaluate((el) => getComputedStyle(el).color),
          staticLight
        );
        assert.equal(
          await page
            .locator('figure.shiki')
            .first()
            .evaluate((el) => getComputedStyle(el).backgroundColor),
          'rgb(36, 41, 46)'
        );
        await page.setViewportSize({ width: 390, height: 1000 });
        assert(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth + 1
          )
        );
        await page.screenshot({
          path: `agent-screenshots/highlight-static-${name}.png`,
        });
      }
      assert.deepEqual(errors, []);
      console.log(
        `${name}: editor/preview semantic tokens, light/dark, exact copy and RWD passed; static output checked when STATIC_ORIGIN is set`
      );
    } finally {
      await browser.close();
    }
  }
  const saved = await (
    await fetch(`${origin}/api/workspace/page?path=highlight.mdx`)
  ).json();
  assert.equal(saved.post.markdown, markdown);
} finally {
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
