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
  await mkdtemp(path.join(os.tmpdir(), 'notes-x-grid-'))
);
const cardSource = (author) =>
  `<XPostCard author="${author}" handle="@example" timestamp="2026-11-06" sourceUrl="https://x.com/example/status/12345" fetchedAt="2026-11-06T00:00:00Z">\n\nKeep **${author}** and [named link](https://example.com/article "Keep title").\n\n</XPostCard>`;
const source = `## First heading\n\nBefore **bold**.\n\n${cardSource('First')}\n\n${cardSource('Second')}\n\n### Nested heading\n\nAfter.\n`;
let server, browser;
try {
  await mkdir(path.join(root, 'pages'));
  await writePublishedBlogMeta(path.join(root, 'pages'));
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
        GENERATED_CONTENT_DIR: path.join(root, 'generated/content'),
        BLOG_OUT_DIR: path.join(root, 'site'),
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
    const r = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(r.ok, await r.clone().text());
    return r.json();
  };
  let note = (
    await api('page', {
      path: 'layout.mdx',
      frontmatter: { title: 'Card layout', workspaceId: 'blog' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=layout.mdx')).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const p = await read();
      if (predicate(p.markdown)) return p;
      if (i > 120) throw Error('Layout save timeout');
      await delay(100);
    }
  };
  for (const engine of [chromium, firefox]) {
    note = await read();
    await api('page', {
      path: note.path,
      revision: note.revision,
      frontmatter: note.frontmatter,
      markdown: source,
    });
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=blog&path=layout.mdx`);
    await page.locator('.x-post-card').first().waitFor();
    const revision = (await read()).revision;
    await page
      .getByRole('button', { name: '貼文卡片排版', exact: true })
      .first()
      .click();
    await page
      .getByRole('button', { name: '與下一張貼文並排', exact: true })
      .click();
    const paired = (await saved((b) => b.includes('<XPostGrid>'))).markdown;
    assert(
      paired.includes(cardSource('First')) &&
        paired.includes(cardSource('Second'))
    );
    const group = page.locator('[data-knowledge="x-post-grid"]');
    await group.waitFor();
    await page.locator('[data-element-type="paragraph"]').first().click();
    await page.keyboard.press('ControlOrMeta+z');
    await saved((b) => b === source);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await saved((b) => b === paired);
    await group
      .getByRole('button', { name: '貼文卡片排版', exact: true })
      .first()
      .click();
    await page
      .getByRole('dialog', { name: '貼文卡片排版設定', exact: true })
      .getByRole('button', { name: '靠右', exact: true })
      .click();
    const edited = (await saved((b) => b.includes('align="right"'))).markdown;
    assert.equal(edited.replace(' align="right"', ''), paired);
    await page.keyboard.press('Escape');
    // The page confirms its save before the reload; a reload while a save
    // is unconfirmed rightly asks to retry it (and hides the outline).
    await page.getByText('筆記已儲存', { exact: true }).first().waitFor();
    const beforeReload = await read();
    await page.reload();
    await group.waitFor();
    await delay(700);
    assert.equal((await read()).revision, beforeReload.revision);
    for (const width of [1440, 1200, 1100, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const boxes = await group.locator('.x-post-card').evaluateAll((cards) =>
        cards.map((card) => {
          const b = card.getBoundingClientRect();
          return { x: b.x, y: b.y, w: b.width, h: b.height };
        })
      );
      const columnWidth = await group
        .locator('.x-post-grid-container')
        .evaluate((el) => el.clientWidth);
      if (columnWidth >= 620)
        assert(Math.abs(boxes[0].y - boxes[1].y) < 2, `${width}: paired`);
      else assert(boxes[1].y >= boxes[0].y + boxes[0].h, `${width}: stacked`);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth
        ),
        `${width}: overflow`
      );
      if (width >= 1100) {
        const nav = page.getByRole('navigation', {
          name: '文件目錄',
          exact: true,
        });
        // A resize can take a frame to lay the outline out.
        await nav.waitFor({ state: 'visible', timeout: 5000 });
        const n = await nav.boundingBox(),
          doc = await page.locator('.cms-document-fieldset').boundingBox();
        assert(n.x >= doc.x + doc.width, `${width}: outline overlaps document`);
        const levels = await nav
          .locator(':scope > button')
          .evaluateAll((els) =>
            els.map((el) => parseFloat(getComputedStyle(el).fontSize))
          );
        assert(levels[0] > levels[1]);
      }
    }
    await page.getByRole('button', { name: '文件目錄', exact: true }).click();
    await page
      .getByRole('navigation', { name: '文件目錄', exact: true })
      .getByRole('button', { name: 'Nested heading', exact: true })
      .click();
    await delay(400);
    await page.getByRole('button', { name: '文件目錄', exact: true }).click();
    assert.equal(
      await page.locator('.cms-outline-nav [aria-current]').textContent(),
      'Nested heading'
    );
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 1440, height: 1000 });
    await group.scrollIntoViewIfNeeded();
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: `agent-screenshots/x-grid-${engine.name()}-desktop.png`,
    });
    const preview = await browser.newPage({
      viewport: { width: 1200, height: 900 },
    });
    await preview.goto(
      `${origin}/preview?page=${encodeURIComponent(beforeReload.id)}`
    );
    await preview.locator('.x-post-grid .x-post-card').first().waitFor();
    assert.equal(await preview.locator('.x-post-grid .x-post-card').count(), 2);
    await preview.setViewportSize({ width: 390, height: 844 });
    assert(
      await preview.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await preview.screenshot({
      path: `agent-screenshots/x-grid-${engine.name()}-preview-mobile.png`,
    });
    await preview.close();
    await group
      .getByRole('button', { name: '拆成獨立卡片', exact: true })
      .click();
    await saved(
      (b) => !b.includes('XPostGrid') && b.includes(cardSource('Second'))
    );
    await page.locator('[data-element-type="paragraph"]').first().click();
    await page.keyboard.press('ControlOrMeta+z');
    await saved((b) => b === edited);
    assert.notEqual((await read()).revision, revision);
    // The page has confirmed its own last save (undo) before the note is
    // changed behind its back; otherwise the reload rightly finds a local
    // change and a newer version: a conflict.
    await page.getByText('筆記已儲存', { exact: true }).first().waitFor();
    const separated = source.replace(
      `${cardSource('First')}\n\n${cardSource('Second')}`,
      `${cardSource('First')}\n\nKeep this commentary.\n\n${cardSource('Second')}`
    );
    const current = await read();
    const blocked = (
      await api('page', {
        path: current.path,
        revision: current.revision,
        frontmatter: current.frontmatter,
        markdown: separated,
      })
    ).post;
    await page.reload();
    // The editor focuses its first line after loading, which closes an
    // options panel opened at the same moment: let it settle, and reopen
    // the panel if it closed anyway.
    // The button in the panel that is open (the other card's closed panel
    // has one too).
    const pairButton = page
      .locator('.cms-card-options-panel:popover-open')
      .getByRole('button', { name: '與下一張貼文並排', exact: true });
    await page.locator('.x-post-card').first().waitFor();
    await delay(700);
    for (let attempt = 0; ; attempt++) {
      await page
        .getByRole('button', { name: '貼文卡片排版', exact: true })
        .first()
        .click();
      try {
        await pairButton.waitFor({ state: 'visible', timeout: 2000 });
        break;
      } catch (error) {
        if (attempt >= 2) throw error;
      }
    }
    await pairButton.click();
    await page
      .getByText(
        '下一個區塊不是貼文卡片。請先將兩張卡片移到一起，再選擇並排。',
        { exact: true }
      )
      .waitFor();
    await delay(600);
    assert.equal(
      (await read()).revision,
      blocked.revision,
      'Cannot skip or delete intervening commentary'
    );
    await api('page', {
      path: blocked.path,
      revision: blocked.revision,
      frontmatter: blocked.frontmatter,
      markdown: edited,
    });
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: pair/split, exact slot preservation, undo/redo, reload, compact outline and six RWD widths, private preview passed.`
    );
    await browser.close();
    browser = null;
  }
  const final = await read();
  await api('publish', {
    path: final.path,
    revision: final.revision,
    publicationRevision: null,
  });
  const env = {
    ...process.env,
    WORKSPACE_DIR: root,
    PUBLICATION_DIR: path.join(root, 'publications'),
    GENERATED_CONTENT_DIR: path.join(root, 'generated/content'),
    BLOG_OUT_DIR: path.join(root, 'site'),
  };
  for (const args of [
    ['scripts/export-blog.mjs'],
    ['node_modules/astro/bin/astro.mjs', 'build'],
  ]) {
    const child = spawn(process.execPath, args, { env, stdio: 'pipe' });
    let logs = '';
    child.stdout.on('data', (chunk) => (logs = (logs + chunk).slice(-4000)));
    child.stderr.on('data', (chunk) => (logs = (logs + chunk).slice(-4000)));
    assert.equal(
      await new Promise((resolve) => child.on('exit', resolve)),
      0,
      logs
    );
  }
  const html = await readFile(
    path.join(root, 'site/blog/card-layout/index.html'),
    'utf8'
  );
  assert(
    html.includes('x-post-grid') &&
      html.includes('First') &&
      html.includes('Second')
  );
  browser = await chromium.launch();
  const published = await browser.newPage();
  await published.route('https://paired-static.test/**', async (route) => {
    const url = new URL(route.request().url());
    const file = path.join(
      root,
      'site',
      url.pathname === '/'
        ? 'blog/card-layout/index.html'
        : decodeURIComponent(url.pathname).replace(/^\//, '')
    );
    try {
      await route.fulfill({
        body: await readFile(file),
        contentType: file.endsWith('.css')
          ? 'text/css'
          : file.endsWith('.js')
            ? 'text/javascript'
            : 'text/html',
      });
    } catch {
      await route.fulfill({ status: 404, body: '' });
    }
  });
  for (const width of [1200, 390]) {
    await published.setViewportSize({ width, height: 900 });
    await published.goto('https://paired-static.test/');
    const cards = published.locator('.x-post-grid .x-post-card');
    assert.equal(await cards.count(), 2);
    const first = await cards.nth(0).boundingBox(),
      second = await cards.nth(1).boundingBox();
    if (width === 1200) assert(Math.abs(first.y - second.y) < 2);
    else assert(second.y >= first.y + first.height);
    assert(
      await published.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await published.screenshot({
      path: `agent-screenshots/x-grid-static-${width}.png`,
    });
  }
  console.log(
    'Isolated static publication: paired desktop cards and mobile stacking passed.'
  );
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
