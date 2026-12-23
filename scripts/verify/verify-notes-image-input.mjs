import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import remarkParse from 'remark-parse';
import { unified } from 'unified';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';

const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-image-input-'))
);
let browser, server;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, 'image.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="40"><rect width="800" height="40" fill="teal"/></svg>'
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    'rtk',
    ['proxy', process.execPath, '--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_PORT: String(port),
        NOTES_HOST: '127.0.0.1',
        NOTES_FINANCE_AUTOSYNC: '0',
      },
      stdio: 'pipe',
      detached: true,
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let attempt = 0; ; attempt++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (attempt > 160) throw new Error(logs);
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
  for (const engine of [chromium, firefox].filter((engine) =>
    (process.env.TEST_BROWSER ?? 'chromium,firefox')
      .split(',')
      .includes(engine.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    for (const width of [1280, 390]) {
      const markdown =
        'Before sentinel.\n\n![Original alt](image.svg "Original title")\n\nAfter sentinel.\n';
      const original = (
        await api('page', {
          path: `input-${engine.name()}-${width}.mdx`,
          frontmatter: {
            title: 'Image input safety',
            workspaceId: 'blog',
            custom: { untouched: true },
          },
          markdown,
        })
      ).post;
      const page = await browser.newPage({ viewport: { width, height: 1000 } });
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      let writes = 0;
      page.on('request', (request) => {
        if (
          request.method() === 'POST' &&
          new URL(request.url()).pathname === '/api/workspace/save'
        )
          writes++;
      });
      const read = async () => (await api(`page?id=${original.id}`)).post;
      await page.goto(
        `${origin}/app?workspace=blog&path=${encodeURIComponent(original.path)}`
      );
      const image = page.locator('[data-knowledge="image"]').first();
      await image.locator('img').first().waitFor();
      const blocks = page.locator('.yoopta-editor [data-yoopta-block-id]');
      const originalBlocks = await blocks.count();
      const options = page.getByRole('dialog', {
        name: '圖片設定',
        exact: true,
      });
      await image.hover();
      await image
        .getByRole('button', { name: '圖片設定', exact: true })
        .click();
      await options.locator('.cms-image-source-settings summary').click();
      const alt = options.getByLabel('圖片替代文字', { exact: true });
      await alt.scrollIntoViewIfNeeded();
      // A short note puts these top-layer controls below the editor's bottom.
      // Upstream blank-space mousedown must never treat that as a note click.
      const geometry = await alt.evaluate((element) => ({
        inputY:
          element.getBoundingClientRect().top +
          element.getBoundingClientRect().height / 2,
        editorBottom: document
          .querySelector('.yoopta-editor')
          .getBoundingClientRect().bottom,
      }));
      if (width === 1280)
        assert(
          geometry.inputY > geometry.editorBottom,
          JSON.stringify(geometry)
        );
      await alt.click();
      assert(
        await alt.evaluate((element) => document.activeElement === element),
        'clicking an image form input must keep focus in that input'
      );
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.insertText('Alt 中文🙂 with **literal** text');
      assert.equal(await alt.inputValue(), 'Alt 中文🙂 with **literal** text');
      assert.equal(
        await blocks.count(),
        originalBlocks,
        'settings clicks must not insert blank editor paragraphs'
      );
      await delay(1100);
      assert.equal(
        (await read()).revision,
        original.revision,
        'editing an unapplied image form does not save the note'
      );
      assert.equal(writes, 0);
      await options
        .getByLabel('圖片提示文字', { exact: true })
        .fill('Updated title');
      await options
        .getByRole('button', { name: '套用圖片設定', exact: true })
        .click();
      let saved;
      for (let attempt = 0; ; attempt++) {
        saved = await read();
        if (saved.revision !== original.revision) break;
        if (attempt > 100) throw new Error('Image settings were not saved');
        await delay(100);
      }
      const parsed = unified().use(remarkParse).parse(saved.markdown);
      const imageNode = parsed.children
        .flatMap((node) => node.children ?? [])
        .find((node) => node.type === 'image');
      assert(imageNode, saved.markdown);
      assert.equal(imageNode.alt, 'Alt 中文🙂 with **literal** text');
      assert.equal(imageNode.title, 'Updated title');
      assert.equal(imageNode.url, 'image.svg');
      assert.equal(saved.markdown.split('Alt 中文🙂').length - 1, 1);
      assert(saved.markdown.startsWith('Before sentinel.\n\n'));
      assert(saved.markdown.endsWith('\n\nAfter sentinel.\n'));
      assert.deepEqual(saved.frontmatter.custom, { untouched: true });
      assert.equal(await blocks.count(), originalBlocks);
      await page.locator('.cms-save-status[data-state="saved"]').waitFor();
      const appliedRevision = saved.revision;
      const appliedWrites = writes;
      await image
        .getByRole('button', { name: '放大檢視圖片', exact: true })
        .click();
      await page.locator('.cms-image-viewer[open]').waitFor();
      // A backdrop click below the editor still belongs to the viewer.
      await page.mouse.click(4, 980);
      await page
        .locator('.cms-image-viewer[open]')
        .waitFor({ state: 'hidden' });
      assert.equal(await blocks.count(), originalBlocks);
      await delay(1100);
      assert.equal(writes, appliedWrites);
      assert.equal((await read()).revision, appliedRevision);

      // Native body input remains available after closing overlays.
      await page
        .locator('[data-slate-string]')
        .filter({ hasText: 'After sentinel.' })
        .last()
        .click();
      await page.keyboard.press('End');
      await page.keyboard.insertText('Intentional new body paragraph.');
      for (let attempt = 0; ; attempt++) {
        const current = await read();
        if (current.markdown.includes('Intentional new body paragraph.')) break;
        if (attempt > 100)
          throw new Error('Normal editor text insertion stopped working');
        await delay(100);
      }
      assert.deepEqual(errors, []);
      await page.close();
      console.log(
        `${engine.name()} ${width}px: top-layer image fields retain focus and literal input, no pre-apply note writes or extra paragraphs, explicit apply preserves surrounding MDX.`
      );
    }
    await browser.close();
    browser = undefined;
  }
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise((resolve) => server.once('exit', resolve));
    process.kill(-server.pid, 'SIGTERM');
    await exited;
  }
  await rm(root, { recursive: true, force: true });
}
