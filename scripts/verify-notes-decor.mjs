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
import sharp from 'sharp';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-decor-'))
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
  // A valid 2×1 PNG; strict decoders (Firefox) reject hand-made bytes.
  const png = await sharp({
    create: { width: 2, height: 1, channels: 3, background: '#c33' },
  })
    .png()
    .toBuffer();
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `Decor ${name}` }))
      .workspace.id;
    const note = (
      await api('page', {
        frontmatter: { title: 'Decor note', workspaceId: workspace },
        markdown: 'Body text stays exactly.\n',
      })
    ).post;
    const read = async () =>
      (await api('pages')).posts.find((post) => post.id === note.id);
    const file = async () =>
      readFile(path.join(pages, (await read()).path), 'utf8');
    const until = async (predicate, label) => {
      for (let i = 0; ; i++) {
        const source = await file();
        if (predicate(source)) return source;
        if (i > 80) throw Error(`${label} not saved:\n${source}`);
        await delay(100);
      }
    };

    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    const url = `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`;
    await page.goto(url);
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value ===
        'Decor note'
    );

    // Icon from the grid, saved in the MDX frontmatter.
    await page.getByRole('button', { name: '新增圖示' }).click();
    const iconDialog = page.getByRole('dialog', { name: '頁面圖示' });
    await iconDialog.getByRole('button', { name: '使用 📘' }).click();
    // Stored as the emoji itself, not a \U escape, so the MDX file stays readable.
    let source = await until((text) => /^icon: "?📘"?$/m.test(text), 'icon');
    assert(source.endsWith('Body text stays exactly.\n'), source);
    await page
      .getByRole('navigation', { name: '筆記頁面' })
      .getByText('📘')
      .waitFor();
    // Custom emoji replaces it.
    await page.getByRole('button', { name: /更換頁面圖示/ }).click();
    await iconDialog.getByRole('textbox', { name: '自訂圖示' }).fill('🧪');
    await iconDialog.getByRole('button', { name: '使用', exact: true }).click();
    await until((text) => /^icon: "?🧪"?$/m.test(text), 'custom icon');

    // Cover upload stores the attachment path; the image renders.
    await page.getByRole('button', { name: '新增封面' }).click();
    const coverDialog = page.getByRole('dialog', { name: '頁面封面' });
    await coverDialog.getByLabel('選擇封面圖片').setInputFiles({
      name: 'cover.png',
      mimeType: 'image/png',
      buffer: png,
    });
    source = await until((text) => /^cover: \S+\.png$/m.test(text), 'cover');
    const cover = page.locator('.cms-page-cover img');
    await cover.waitFor();
    await page.waitForFunction(
      () => document.querySelector('.cms-page-cover img')?.naturalWidth === 2
    );

    // Survives reload; ⌘K shows the icon.
    await page.reload();
    await page.locator('.cms-page-cover img').waitFor();
    await page
      .getByRole('button', { name: /更換頁面圖示（目前 🧪）/ })
      .waitFor();
    await page.keyboard.press('ControlOrMeta+k');
    const dialog = page.getByRole('dialog', { name: '快速搜尋' });
    await dialog.getByRole('combobox', { name: '搜尋筆記' }).fill('Decor');
    await dialog
      .getByRole('option')
      .filter({ hasText: '🧪' })
      .first()
      .waitFor();
    await page.keyboard.press('Escape');

    await page.setViewportSize({ width: 390, height: 844 });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({ path: `agent-screenshots/decor-${name}-390.png` });
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.screenshot({ path: `agent-screenshots/decor-${name}-1280.png` });

    // Removing both clears the frontmatter keys; the body never changed.
    await page.getByRole('button', { name: '更換封面' }).click({ force: true });
    await coverDialog.getByRole('button', { name: /移除封面/ }).click();
    await page.getByRole('button', { name: /更換頁面圖示/ }).click();
    await iconDialog.getByRole('button', { name: /移除圖示/ }).click();
    source = await until(
      (text) => !/^icon:/m.test(text) && !/^cover:/m.test(text),
      'removal'
    );
    assert(source.endsWith('Body text stays exactly.\n'), source);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${name}: icon grid/custom, cover upload, frontmatter-only storage, reload, tree/⌘K icon, mobile and removal passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/decor-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
