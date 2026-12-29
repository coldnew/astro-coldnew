import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import { createServer as createHttpServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import sharp from 'sharp';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-bookmark-'))
);
let harness, browser, site;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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
  // A third-party site, only ever fetched by the notes server.
  const png = await sharp({
    create: { width: 800, height: 400, channels: 3, background: '#e85d04' },
  })
    .png()
    .toBuffer();
  const hits = [];
  let articleTitle = '測試文章';
  site = createHttpServer((req, res) => {
    hits.push(req.url);
    if (req.url === '/article') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(
        `<html><head><title>fallback</title><meta property="og:title" content="${articleTitle}"><meta property="og:description" content="一段 & 摘要"><meta property="og:site_name" content="Example Site"><meta property="og:image" content="/cover.png"></head><body>hi</body></html>`
      );
    } else if (req.url === '/cover.png') {
      res.writeHead(200, { 'Content-Type': 'image/png' });
      res.end(png);
    } else {
      res.writeHead(404);
      res.end('missing');
    }
  });
  await new Promise((r) => site.listen(0, '127.0.0.1', r));
  const siteOrigin = `http://127.0.0.1:${site.address().port}`;

  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    hits.length = 0;
    articleTitle = '測試文章';
    const note = (
      await api('page', {
        frontmatter: { title: `Links ${name}`, workspaceId: 'blog' },
        markdown: 'Reading.\n',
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
    const thirdParty = [];
    page.on('request', (request) => {
      if (request.url().startsWith(siteOrigin)) thirdParty.push(request.url());
    });
    await page.goto(
      `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
    );
    const leaf = page
      .locator('[data-yoopta-block-id] [data-slate-string]')
      .filter({ hasText: 'Reading.' });
    await leaf.waitFor();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await page.keyboard.press('Enter');
    // The caret is on the new, empty line before anything is typed ("/"
    // right after "Reading." would stay a plain slash).
    // Sometimes the caret is lost after Enter while the new line exists:
    // click into the empty line then.
    const caretOnEmptyLine = () =>
      page.evaluate(() => {
        const node = window.getSelection()?.anchorNode;
        const element = node?.nodeType === 1 ? node : node?.parentElement;
        const block = element?.closest('[data-yoopta-block-id]');
        return (
          Boolean(block) &&
          !block.textContent.replace(/[\u200b\ufeff]/g, '').trim()
        );
      });
    const emptyLine = page
      .locator('[data-yoopta-block-id]')
      .filter({ hasNotText: 'Reading.' })
      .last();
    await emptyLine.waitFor();
    if (!(await caretOnEmptyLine())) {
      await delay(500);
      if (!(await caretOnEmptyLine()))
        await emptyLine.locator('[data-slate-node="element"]').first().click();
    }
    await page.waitForFunction(() => {
      const node = window.getSelection()?.anchorNode;
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      const block = element?.closest('[data-yoopta-block-id]');
      return (
        Boolean(block) &&
        !block.textContent.replace(/[\u200b\ufeff]/g, '').trim()
      );
    });
    await delay(200);
    // Bookmarks are made from 連結 (/bookmark and /書籤 find it).
    await page.keyboard.type('/bookmark', { delay: 40 });
    await page
      .locator('.cms-slash-menu')
      .filter({ hasText: '選擇顯示為連結或卡片' })
      .waitFor();
    await page.keyboard.press('Enter');
    const input = page.getByLabel('連結網址');
    // The address field takes focus as soon as the block appears.
    await page.waitForFunction(
      () => document.activeElement?.getAttribute('aria-label') === '連結網址'
    );
    const asCard = () =>
      page.getByRole('button', { name: '轉為卡片', exact: true }).click();

    // A failing address keeps the form and says why.
    await page.keyboard.type(`${siteOrigin}/missing`);
    await asCard();
    await page.getByRole('alert').filter({ hasText: '網站回應 404' }).waitFor();
    assert.equal(await input.inputValue(), `${siteOrigin}/missing`);

    await input.fill(`${siteOrigin}/article`);
    await asCard();
    const text = await until(
      (md) => md.includes('<Bookmark url='),
      'bookmark saved'
    );
    const match =
      /<Bookmark url="([^"]+)" title="測試文章" description="一段 &amp; 摘要" site="Example Site" image="\/blog\/_bookmarks\/([a-f0-9]{64})\.webp" \/>/.exec(
        text
      );
    assert(match, text);
    assert.equal(match[1], `${siteOrigin}/article`);
    const stored = await sharp(
      path.join(pages, '_bookmarks', `${match[2]}.webp`)
    ).metadata();
    assert.equal(stored.format, 'webp');
    assert.equal(stored.width, 720);

    const card = page.getByRole('link', { name: '書籤：測試文章' });
    await card.waitFor();
    assert.equal(await card.getAttribute('href'), `${siteOrigin}/article`);
    await card.locator('img').evaluate((img) =>
      img.complete && img.naturalWidth
        ? null
        : new Promise((resolve, reject) => {
            img.onload = resolve;
            img.onerror = reject;
          })
    );

    // Refresh picks up a changed title.
    articleTitle = '新標題';
    await card.hover();
    await page.getByRole('button', { name: '重新讀取書籤' }).click();
    await until((md) => md.includes('title="新標題"'), 'refreshed');
    await page.reload();
    await page.getByRole('link', { name: '書籤：新標題' }).waitFor();

    // The private preview shows the card with the local image copy.
    const preview = await browser.newPage();
    preview.on('request', (request) => {
      if (request.url().startsWith(siteOrigin)) thirdParty.push(request.url());
    });
    await preview.goto(`${origin}/preview?page=${encodeURIComponent(note.id)}`);
    const shown = preview.locator('a.note-bookmark', { hasText: '新標題' });
    await shown.waitFor();
    assert.match(
      await shown.locator('img').getAttribute('src'),
      /^\/api\/workspace\/assets\?path=_bookmarks%2F[a-f0-9]{64}\.webp$/
    );
    await preview.close();
    // Browsers never contacted the site; the server fetched it four times.
    assert.deepEqual(thirdParty, []);
    assert.deepEqual(hits, [
      '/missing',
      '/article',
      '/cover.png',
      '/article',
      '/cover.png',
    ]);

    // Publishing copies the image with the page.
    const fresh = (await api(`page?path=${encodeURIComponent(note.path)}`))
      .post;
    await api('publish', {
      path: fresh.path,
      revision: fresh.revision,
      settings: { slug: `links-${name}` },
    });
    const manifest = JSON.parse(
      await readFile(path.join(root, 'publications', 'manifest.json'), 'utf8')
    );
    const snapshot = JSON.parse(
      await readFile(
        path.join(
          root,
          'publications',
          'snapshots',
          `${manifest.entries[note.id].snapshot}.json`
        ),
        'utf8'
      )
    );
    assert(
      snapshot.assets.some(
        (asset) => asset.path === `_bookmarks/${match[2]}.webp`
      ),
      JSON.stringify(snapshot.assets)
    );

    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: /書籤 with a 404 error, Open Graph card with a hashed WebP copy, refresh, private preview, no browser requests to the site and publish capture passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/bookmark-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  site?.close();
  await rm(root, { recursive: true, force: true });
}
