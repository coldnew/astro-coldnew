import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import sharp from 'sharp';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-x-layout-'));
const source =
  'Before **bold**.\n\n<XPostCard author="Example" handle="@example" timestamp="2026-11-06" sourceUrl="https://x.com/example/status/12345" fetchedAt="2026-11-06T00:00:00Z">\n\nKeep **formatting** and [named link](https://example.com/article "Keep title").\n\n</XPostCard>\n\nAfter.\n';
let server, browser;
try {
  await mkdir(path.join(root, 'pages'));
  const assets = path.join(root, 'pages/_twitter');
  await mkdir(assets, { recursive: true });
  await writeFile(
    path.join(assets, `${'a'.repeat(64)}.webp`),
    await sharp({
      create: { width: 600, height: 900, channels: 3, background: '#c78751' },
    })
      .webp()
      .toBuffer()
  );
  await writeFile(
    path.join(assets, `${'b'.repeat(64)}.mp4`),
    await readFile('scripts/fixtures/x-video.mp4')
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
      frontmatter: { title: 'Card layout', workspaceId: 'personal' },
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
    await page.goto(`${origin}/app?workspace=personal&path=layout.mdx`);
    const card = page.locator('.x-post-card');
    await card.waitFor();
    const menu = page.getByRole('dialog', {
      name: '貼文卡片排版設定',
      exact: true,
    });
    const open = async () => {
      await page
        .getByRole('button', { name: '貼文卡片排版', exact: true })
        .click();
      await menu.waitFor();
    };
    const geometry = async (align, width) => {
      const box = await card.evaluate((el) => {
        const a = el.getBoundingClientRect(),
          b = el.closest('.yoopta-editor').getBoundingClientRect();
        return { x: a.x, w: a.width, rootX: b.x, rootW: b.width };
      });
      const expectedX =
        box.rootX +
        (align === 'center'
          ? (box.rootW - box.w) / 2
          : align === 'right'
            ? box.rootW - box.w
            : 0);
      assert(Math.abs(box.x - expectedX) < 2);
      assert(
        Math.abs(
          box.w -
            Math.min(
              box.rootW,
              width === 'full' ? box.rootW : width === 'wide' ? 640 : 440
            )
        ) < 2
      );
    };
    await open();
    await menu.getByRole('button', { name: '置中', exact: true }).click();
    const centered = (await saved((b) => b.includes('align="center"')))
      .markdown;
    assert.equal(centered.replace(' align="center"', ''), source);
    await geometry('center', 'compact');
    await menu.getByRole('button', { name: '靠右', exact: true }).click();
    await saved((b) => b.includes('align="right"'));
    await geometry('right', 'compact');
    await menu.getByLabel('卡片寬度', { exact: true }).selectOption('wide');
    await saved((b) => b.includes('width="wide"'));
    await geometry('right', 'wide');
    await menu.getByLabel('卡片寬度', { exact: true }).selectOption('full');
    const full = (await saved((b) => b.includes('width="full"'))).markdown;
    await geometry('right', 'full');
    await page.keyboard.press('Escape');
    await page.locator('[data-element-type="paragraph"]').first().click();
    await page.keyboard.press('ControlOrMeta+z');
    await saved(
      (b) => b.includes('width="wide"') && !b.includes('width="full"')
    );
    await geometry('right', 'wide');
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await saved((b) => b === full);
    await geometry('right', 'full');
    await open();
    await menu.getByRole('button', { name: '置中', exact: true }).click();
    await saved((b) => b.includes('align="center"'));
    await menu.getByLabel('卡片寬度', { exact: true }).selectOption('compact');
    await saved((b) => b.includes('width="compact"'));
    await page.keyboard.press('Escape');
    await geometry('center', 'compact');
    const before = await read();
    await page.reload();
    await card.waitFor();
    await delay(1000);
    assert.equal((await read()).revision, before.revision);
    await geometry('center', 'compact');
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    const bounds = await menu.boundingBox();
    assert(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= 390 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= 844
    );
    await page.keyboard.press('Escape');
    await geometry('center', 'compact');
    assert.equal(
      await card.locator('.x-post-card-body a').getAttribute('href'),
      'https://example.com/article'
    );
    // A recipe photo and portrait clip should share a row, as in the food note.
    const mixedSource = `<XPostCard align="center" photos="/blog/_twitter/${'a'.repeat(64)}.webp" video="/blog/_twitter/${'b'.repeat(64)}.mp4" videoAspect="360/449" author="Recipe" handle="@recipe" timestamp="2026-11-14" sourceUrl="https://x.com/recipe/status/12345" fetchedAt="2026-11-14T00:00:00Z">\n\nRecipe **instructions** and [source](https://example.com).\n\n</XPostCard>\n`;
    const mixed = (
      await api('page', {
        path: `mixed-${engine.name()}.mdx`,
        frontmatter: { title: 'Mixed recipe media', workspaceId: 'personal' },
        markdown: mixedSource,
      })
    ).post;
    await page.setViewportSize({ width: 1440, height: 1000 });
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(mixed.path)}`
    );
    await card.locator('.x-post-card-video').waitFor();
    const mediaGeometry = async (target, beside) => {
      await target.locator('.x-post-card-photos img').waitFor();
      await target.locator('.x-post-card-photos img').scrollIntoViewIfNeeded();
      // Poll from Node: Firefox with page scripts disabled does not reliably
      // settle image.decode() promises evaluated in the page.
      for (let attempt = 0; ; attempt++) {
        if (
          await target
            .locator('.x-post-card-photos img')
            .evaluate((image) => image.complete && image.naturalWidth > 0)
        )
          break;
        assert(attempt < 50, 'Photo failed to load');
        await delay(100);
      }
      await delay(120);
      const boxes = await target.evaluate((el) => {
        const image = el
          .querySelector('.x-post-card-photos')
          .getBoundingClientRect();
        const video = el.querySelector('video').getBoundingClientRect();
        return { image: image.toJSON(), video: video.toJSON() };
      });
      if (beside) {
        assert(
          boxes.video.left >= boxes.image.right + 8,
          JSON.stringify(boxes)
        );
        assert(
          Math.abs(boxes.video.top - boxes.image.top) < 2,
          JSON.stringify(boxes)
        );
      } else
        assert(
          boxes.video.top >= boxes.image.bottom + 4,
          JSON.stringify(boxes)
        );
    };
    await mediaGeometry(card, true);
    assert.equal(await card.getAttribute('data-width'), 'full');
    assert.equal((await api(`page?id=${mixed.id}`)).post.markdown, mixedSource);
    await open();
    assert.equal(
      await menu.getByLabel('卡片寬度', { exact: true }).inputValue(),
      'full'
    );
    await menu.getByLabel('卡片寬度', { exact: true }).selectOption('compact');
    await mediaGeometry(card, false);
    await menu.getByLabel('卡片寬度', { exact: true }).selectOption('full');
    await page.keyboard.press('Escape');
    await mediaGeometry(card, true);
    await delay(1200);
    const mixedSaved = (await api(`page?id=${mixed.id}`)).post;
    assert.equal(mixedSaved.markdown.replace(' width="full"', ''), mixedSource);
    await page.reload();
    await card.waitFor();
    await mediaGeometry(card, true);
    await page.setViewportSize({ width: 390, height: 844 });
    await mediaGeometry(card, false);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    const preview = await browser.newPage({
      viewport: { width: 1440, height: 1000 },
      javaScriptEnabled: false,
    });
    await preview.goto(
      `${origin}/preview?page=${encodeURIComponent(mixed.id)}`
    );
    await mediaGeometry(preview.locator('.x-post-card'), true);
    await preview.setViewportSize({ width: 390, height: 844 });
    await mediaGeometry(preview.locator('.x-post-card'), false);
    await preview.close();
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: per-card alignment, width presets, exact source, undo/redo, mixed photo/video row, compact/mobile stack, reload and no-JS preview passed.`
    );
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
