import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-image-layout-'));
const source = `Before **bold**.

![standalone](image.svg "Original title")

<ImageGrid columns="2">

<ImageGridItem title="Left">

![left](image.svg)

</ImageGridItem>

<ImageGridItem title="Right">

![right](image.svg)

</ImageGridItem>

</ImageGrid>

After.
`;

let server, browser;
try {
  await mkdir(path.join(root, 'pages'));
  await writeFile(
    path.join(root, 'pages/image.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="400"><rect width="800" height="400" fill="teal"/></svg>'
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
      frontmatter: { title: 'Image layout', workspaceId: 'personal' },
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
    const images = page.locator('[data-knowledge="image"]'),
      image = images.first();
    await images.nth(2).waitFor();
    await image.locator('.cms-image-open img').evaluate((e) => e.decode());
    const menu = page.getByRole('dialog', { name: '圖片設定', exact: true });
    const open = async (target = image) => {
      await target.locator('.cms-image-figure').hover();
      await target
        .getByRole('button', { name: '圖片設定', exact: true })
        .click();
      await menu.waitFor();
    };
    const geometry = async (target, align, percent) => {
      const box = await target.locator('.cms-image-content').boundingBox(),
        frame = await target.locator('.cms-image-figure').boundingBox(),
        img = await target.locator('.cms-image-open img').boundingBox();
      assert(Math.abs(frame.width - (box.width * percent) / 100) < 2);
      assert(
        Math.abs(
          frame.x -
            (box.x +
              (align === 'center'
                ? (box.width - frame.width) / 2
                : align === 'right'
                  ? box.width - frame.width
                  : 0))
        ) < 2
      );
      assert(Math.abs(img.width / img.height - 2) < 0.02);
    };
    await open();
    await menu.getByRole('button', { name: '靠右', exact: true }).click();
    await saved((b) => b.includes('align="right"'));
    await menu.getByRole('button', { name: '50%', exact: true }).click();
    const half = (await saved((b) => b.includes('width="50"'))).markdown;
    await geometry(image, 'right', 50);
    await menu.getByRole('button', { name: '25%', exact: true }).click();
    await saved((b) => b.includes('width="25"'));
    await geometry(image, 'right', 25);
    await page.keyboard.press('Escape');
    await page.locator('[data-element-type="paragraph"]').first().click();
    await page.keyboard.press('ControlOrMeta+z');
    await saved((b) => b === half);
    await page.keyboard.press('ControlOrMeta+Shift+z');
    await saved((b) => b.includes('width="25"'));
    await open();
    const custom = menu.getByLabel('自訂圖片寬度百分比', { exact: true });
    const revision = (await read()).revision;
    await custom.fill('101');
    await menu.getByRole('button', { name: '套用寬度', exact: true }).click();
    await delay(1000);
    assert.equal(
      (await read()).revision,
      revision,
      'Invalid size does not write'
    );
    await custom.fill('37');
    await custom.press('Enter');
    await saved((b) => b.includes('width="37"'));
    await geometry(image, 'right', 37);
    await menu.getByRole('button', { name: '原始尺寸', exact: true }).click();
    await saved((b) => !b.includes('width="37"'));
    assert.equal(
      await image.locator('.cms-image-figure').getAttribute('data-align'),
      'right'
    );
    await menu.getByRole('button', { name: '75%', exact: true }).click();
    await saved((b) => b.includes('width="75"'));
    await menu.getByRole('button', { name: '置中', exact: true }).click();
    await saved((b) => !b.includes('align="right"'));
    await geometry(image, 'center', 75);
    await page.keyboard.press('Escape');
    await open(images.nth(1));
    await menu.getByRole('button', { name: '靠左', exact: true }).click();
    await saved((b) => b.includes('align="left"'));
    await menu.getByRole('button', { name: '50%', exact: true }).click();
    const grouped = await saved((b) => b.includes('width="50"'));
    await geometry(images.nth(1), 'left', 50);
    assert(
      grouped.markdown.includes(
        '<ImageGridItem title="Right">\n\n![right](image.svg)'
      )
    );
    assert(grouped.markdown.startsWith('Before **bold**.'));
    await page.keyboard.press('Escape');
    await page.reload();
    await images.nth(2).waitFor();
    await image.locator('.cms-image-open img').evaluate((e) => e.decode());
    await delay(1000);
    assert.equal((await read()).revision, grouped.revision);
    await geometry(image, 'center', 75);
    await page.setViewportSize({ width: 390, height: 844 });
    await open();
    const bounds = await menu.boundingBox();
    assert(
      bounds.x >= 0 &&
        bounds.x + bounds.width <= 390 &&
        bounds.y >= 0 &&
        bounds.y + bounds.height <= 844
    );
    await menu.screenshot({
      path: `agent-screenshots/image-layout-${engine.name()}-menu.png`,
    });
    await page.keyboard.press('Escape');
    await geometry(image, 'center', 75);
    const preview = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await preview.goto(origin + grouped.previewUrl);
    const figure = preview.locator('article .prose > figure').first();
    await figure.locator('img').evaluate((e) => e.decode());
    const frame = await figure.boundingBox(),
      outer = await preview.locator('article .prose').first().boundingBox();
    assert(Math.abs(frame.width - outer.width * 0.75) < 2);
    assert(Math.abs(frame.x - outer.x - (outer.width - frame.width) / 2) < 2);
    assert(
      Math.abs(
        (await figure.locator('img').boundingBox()).width /
          (await figure.locator('img').boundingBox()).height -
          2
      ) < 0.02
    );
    await preview.screenshot({
      path: `agent-screenshots/image-layout-${engine.name()}-preview.png`,
    });
    await preview.close();
    assert.deepEqual(errors, []);
    console.log(
      `${engine.name()}: image presets, numeric size, validation, alignment, aspect ratio, original-size reset, undo/redo, grid slot preservation, reload, mobile and preview passed.`
    );
    await browser.close();
    browser = null;
  }
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
