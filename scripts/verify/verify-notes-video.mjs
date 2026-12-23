import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, realpath, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { writePublishedBlogMeta } from '../lib/verify-blog-meta.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-video-'))
);
let server, browser;
const legacy =
  '<iframe width="560" height="315" src="https://www.youtube.com/embed/NWnbgwFU1Xg?si=tracking" title="Legacy talk" frameBorder="0" allowFullScreen />';
const source = `Before **bold**.\n\n${legacy}\n\nMiddle paragraph.\n\n<VideoEmbed url="https://youtu.be/NWnbgwFU1Xg?t=90" title="New talk" caption="Original caption" />\n\n${legacy.replace('Legacy talk', 'Untouched legacy')}\n\n<iframe src="https://example.com/keep" title="Unknown iframe" data-keep="yes" />\n\nEnd paragraph.\n`;
try {
  await mkdir(path.join(root, 'pages'));
  await writePublishedBlogMeta(path.join(root, 'pages'));
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  const env = {
    WORKSPACE_DIR: root,
    PUBLICATION_DIR: path.join(root, 'publications'),
    GENERATED_CONTENT_DIR: path.join(root, 'generated/content'),
    BLOG_OUT_DIR: path.join(root, 'site'),
    NOTES_PORT: String(port),
    NOTES_HOST: '127.0.0.1',
  };
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    { env: { ...process.env, ...env }, stdio: 'pipe' }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => (logs += chunk));
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const r = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(r.ok, await r.clone().text());
    return r.json();
  };
  const initial = (
    await api('page', {
      path: 'video.mdx',
      frontmatter: { title: 'Video embed verification', workspaceId: 'blog' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=video.mdx')).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const p = await read();
      if (predicate(p.markdown)) return p;
      if (i > 120) throw Error(`Save not observed: ${p.markdown}`);
      await delay(100);
    }
  };
  browser = withoutServiceWorker(
    await (process.env.VIDEO_BROWSER === 'firefox'
      ? firefox
      : chromium
    ).launch()
  );
  const context = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
  });
  const external = [];
  await context.route('https://www.youtube-nocookie.com/**', (route) => {
    external.push(route.request().url());
    return route.fulfill({
      contentType: 'text/html',
      body: '<body style="margin:0;background:#20252c;color:#fff;display:grid;place-items:center;height:100vh;font:18px sans-serif">Video provider fixture</body>',
    });
  });
  await context.route('https://example.com/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'Unknown iframe kept' })
  );
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${origin}/app?workspace=blog&path=video.mdx`);
  const videos = page.locator('[data-knowledge="video-embed"]');
  await videos.nth(2).waitFor();
  await delay(1100);
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Opening legacy/native videos never rewrites source'
  );
  assert.equal(await videos.count(), 3);
  assert.equal(
    await page.locator('.cms-knowledge-source[data-source-kind="raw"]').count(),
    1
  );
  const first = videos.first();
  assert.equal(
    await first.locator('iframe').getAttribute('src'),
    'https://www.youtube-nocookie.com/embed/NWnbgwFU1Xg'
  );
  assert.equal(await first.locator('iframe').getAttribute('tabindex'), '-1');
  await first.locator('.cms-video-shield').click();
  assert.equal(await first.locator('iframe').getAttribute('tabindex'), '0');
  await first
    .getByRole('button', { name: '結束影片互動', exact: true })
    .click();
  assert.equal(await first.locator('iframe').getAttribute('tabindex'), '-1');
  await first
    .getByRole('button', { name: '開啟影片設定', exact: true })
    .click();
  await first
    .getByLabel('影片網址', { exact: true })
    .fill('https://example.com/not-video');
  await first
    .getByRole('button', { name: '套用影片設定', exact: true })
    .click();
  await first.getByRole('alert').waitFor();
  assert.equal((await read()).revision, initial.revision);
  await first
    .getByLabel('影片網址', { exact: true })
    .fill('https://youtu.be/NWnbgwFU1Xg?t=1m30s');
  await first.getByLabel('影片標題', { exact: true }).fill('Updated talk');
  await first
    .getByLabel('影片說明', { exact: true })
    .fill('Updated caption & details');
  await first
    .getByRole('button', { name: '套用影片設定', exact: true })
    .click();
  const changed = (
    await saved((body) => body.includes('Updated caption &amp; details'))
  ).markdown;
  assert(changed.startsWith('Before **bold**.\n\n'));
  assert(changed.includes('title="Untouched legacy"'));
  assert(changed.includes('data-keep="yes"'));
  assert.equal(
    await first.locator('iframe').getAttribute('title'),
    'Updated talk'
  );
  assert(
    (await first.locator('iframe').getAttribute('src')).endsWith('?start=90')
  );
  const focusText = async () =>
    page.locator('[data-element-type="paragraph"]').first().click();
  await focusText();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === source);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body === changed);
  await first.hover();
  await first
    .getByRole('button', { name: '刪除影片區塊', exact: true })
    .click();
  await saved((body) => !body.includes('Updated talk'));
  await focusText();
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === changed);
  const prior = await read();
  await page.reload();
  await videos.nth(2).waitFor();
  await delay(1100);
  assert.equal((await read()).revision, prior.revision);
  const end = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'End paragraph.' });
  await end.click();
  await page.keyboard.press(
    process.platform === 'darwin' ? 'Meta+ArrowRight' : 'End'
  );
  await page.keyboard.press('Enter');
  await delay(150);
  await page.keyboard.type('/video', { delay: 60 });
  await page.locator('.cms-slash-menu').waitFor();
  await page
    .locator('.cms-slash-list button')
    .filter({ hasText: '嵌入影片' })
    .click();
  await saved((body) => body.includes('url=""'));
  const placeholder = videos.last();
  await placeholder
    .getByLabel('影片網址', { exact: true })
    .fill('https://youtu.be/NWnbgwFU1Xg');
  await placeholder
    .getByRole('button', { name: '套用影片設定', exact: true })
    .click();
  await saved((body) => !body.includes('url=""'));
  await placeholder.hover();
  await placeholder
    .getByRole('button', { name: '刪除影片區塊', exact: true })
    .click();
  await saved((body) => (body.match(/<VideoEmbed/g) || []).length === 2);
  await mkdir('agent-screenshots', { recursive: true });
  const checkLayout = async (target, label) => {
    for (const width of [1440, 390]) {
      await target.setViewportSize({
        width,
        height: width === 390 ? 844 : 1000,
      });
      const frames = target.locator('.note-video-frame');
      for (const el of await frames.all()) {
        const box = await el.boundingBox();
        assert(box.width <= 641 && box.height >= 199);
        assert(await el.evaluate((e) => e.scrollWidth <= e.clientWidth + 1));
        if (box.width >= 356)
          assert(Math.abs(box.width / box.height - 16 / 9) < 0.02);
      }
      await frames.first().scrollIntoViewIfNeeded();
      await target.screenshot({
        path: `agent-screenshots/video-${label}-${width}.png`,
      });
    }
  };
  await checkLayout(page, 'editor');
  const current = await read();
  const preview = await context.newPage();
  await preview.goto(origin + current.previewUrl);
  await preview.locator('.note-video-frame').nth(2).waitFor();
  assert.equal(await preview.locator('.note-video-frame iframe').count(), 3);
  assert.equal(await preview.locator('iframe[data-keep="yes"]').count(), 1);
  await checkLayout(preview, 'preview');
  await preview.close();
  assert.deepEqual(errors, []);
  if (process.env.VIDEO_BROWSER !== 'firefox') {
    await api('publish', {
      path: current.path,
      revision: current.revision,
      publicationRevision: null,
    });
    const command = async (args) => {
      const child = spawn(process.execPath, args, {
        env: { ...process.env, ...env },
        stdio: 'pipe',
      });
      let output = '';
      child.stdout.on('data', (c) => (output = (output + c).slice(-5000)));
      child.stderr.on('data', (c) => (output = (output + c).slice(-5000)));
      assert.equal(
        await new Promise((resolve) => child.on('exit', resolve)),
        0,
        output
      );
    };
    await command(['scripts/export-blog.mjs']);
    await command(['node_modules/astro/bin/astro.mjs', 'build']);
    const staticPage = await context.newPage();
    await staticPage.route('https://video-static.test/**', async (route) => {
      const pathname = decodeURIComponent(
        new URL(route.request().url()).pathname
      );
      const file = path.join(
        root,
        'site',
        pathname === '/'
          ? 'blog/video-embed-verification/index.html'
          : pathname.slice(1)
      );
      try {
        await route.fulfill({
          body: await readFile(file),
          contentType: file.endsWith('.css') ? 'text/css' : 'text/html',
        });
      } catch {
        await route.fulfill({ status: 404, body: '' });
      }
    });
    await staticPage.goto('https://video-static.test/');
    await staticPage.locator('.note-video-frame').nth(2).waitFor();
    assert.equal(
      await staticPage.locator('.note-video-frame iframe').count(),
      3
    );
    assert.equal(
      await staticPage.locator('iframe[data-keep="yes"]').count(),
      1
    );
    await checkLayout(staticPage, 'static');
    await staticPage.close();
  }
  assert(external.length > 0);
  console.log(
    'Video embeds: legacy/native lossless load, settings validation, playback interaction, source preservation, undo/redo/delete, /video insertion, private preview and desktop/mobile layouts passed; Chromium also verified isolated static legacy compatibility.'
  );
} catch (error) {
  if (browser) {
    const p = browser.contexts()[0]?.pages()[0];
    if (p) console.log((await p.locator('body').innerText()).slice(-3000));
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
