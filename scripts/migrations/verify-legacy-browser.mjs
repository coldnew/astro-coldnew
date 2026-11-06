import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';

const report = JSON.parse(
  await readFile('docs/migrations/legacy-articles.json', 'utf8')
);
const targets = [
  'Ultra96-開發紀錄-:-硬體認識.org',
  'Project-Euler-練習.org',
  'webOS-OSE-研究筆記:認識-webOS.org',
  '在-x86-下-chroot-到-ARM-平台的-rootfs.org',
].map((source) => report.articles.find((entry) => entry.source === source));
assert(targets.every(Boolean));
const root = path.resolve(process.env.WORKSPACE_DIR || 'workspace');
const before = await Promise.all(
  targets.map((entry) => readFile(path.join(root, 'pages', entry.path), 'utf8'))
);
const finder = createServer();
await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
const port = finder.address().port;
await new Promise((resolve) => finder.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const server = spawn(
  process.execPath,
  ['--import', 'tsx', 'scripts/notes-server.ts'],
  {
    env: {
      ...process.env,
      WORKSPACE_DIR: root,
      NOTES_HOST: '127.0.0.1',
      NOTES_PORT: String(port),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  }
);
let logs = '';
server.stderr.on('data', (chunk) => {
  logs = (logs + chunk).slice(-4000);
});
try {
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  for (const [name, engine] of [
    ['chromium', chromium],
    ['firefox', firefox],
  ]) {
    const browser = await engine.launch();
    try {
      const context = await browser.newContext();
      const writes = [],
        errors = [],
        broken = [];
      await context.route('**/*', (route) => {
        const request = route.request(),
          url = new URL(request.url());
        if (url.origin !== origin) return route.abort(); // External embeds are not part of offline asset validation.
        if (request.method() !== 'GET') {
          writes.push(url.pathname);
          return route.abort();
        }
        return route.continue();
      });
      const page = await context.newPage();
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('response', (response) => {
        if (response.url().includes('/api/workspace/assets') && !response.ok())
          broken.push(response.url());
      });
      for (const entry of targets) {
        await page.goto(
          `${origin}/preview?page=${encodeURIComponent(entry.pageId)}`
        );
        if (entry.source.startsWith('Project-Euler')) {
          assert.equal(await page.locator('details').count(), 3);
          await page.locator('details summary').first().click();
          assert((await page.locator('body').innerText()).includes('233168'));
        }
        if (entry.source.startsWith('webOS'))
          assert.equal(
            await page.locator('iframe[src*="youtube-nocookie.com"]').count(),
            1
          );
        for (const width of [390, 768, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1
            ),
            `${name} overflow ${entry.source} at ${width}`
          );
          if (entry.source.startsWith('Ultra96')) {
            const grid = page.locator('.note-image-grid').first();
            assert.equal(
              await grid.evaluate(
                (element) =>
                  getComputedStyle(element).gridTemplateColumns.split(' ')
                    .length
              ),
              width === 390 ? 1 : 2
            );
            const image = grid.locator('img').first();
            await image.scrollIntoViewIfNeeded();
            await page.waitForFunction(() => {
              const image = document.querySelector('.note-image-grid img');
              return image?.complete && image.naturalWidth > 0;
            });
            await page.screenshot({
              path: `agent-screenshots/legacy-preview-${name}-${width}.png`,
            });
          }
        }
      }
      const entry = targets[0];
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(entry.path)}`
      );
      await page.locator('.yoopta-editor').waitFor();
      const marker = page.locator('[data-source-kind="excerpt"]');
      await marker.waitFor();
      assert.equal(await marker.locator('summary').innerText(), '摘要分界');
      assert.equal(await marker.locator('details').getAttribute('open'), null);
      await page
        .locator(
          '.cms-image-gallery, .cms-image-gallery-shell, .note-image-grid'
        )
        .first()
        .waitFor({ timeout: 10000 });
      await delay(1200);
      await page.screenshot({
        path: `agent-screenshots/legacy-editor-${name}.png`,
      });
      assert.deepEqual(
        writes,
        [],
        'Viewing imported content must never attempt a save'
      );
      assert.deepEqual(errors, []);
      assert.deepEqual(broken, []);
      console.log(
        `${name}: legacy image grids, toggle answers, video, editor and 390/768/1440px previews passed; writes blocked and none attempted.`
      );
    } finally {
      await browser.close();
    }
  }
  const after = await Promise.all(
    targets.map((entry) =>
      readFile(path.join(root, 'pages', entry.path), 'utf8')
    )
  );
  assert.deepEqual(after, before);
} finally {
  server.kill('SIGTERM');
}
