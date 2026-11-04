import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, unlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { pagesDir } from './workspace-paths.mjs';

const file = `cms-knowledge-fixture-${randomUUID()}.mdx`;
const source =
  '## Verification\n\nOriginal **bold** paragraph.\n\nRead [external](https://example.com "Link title").\n\n> [!WARNING] Attention\n> Keep **rich** text.\n\n<Callout type="info" title="JSX">\n\nJSX **body**.\n\n</Callout>\n\n```mermaid\ngraph TD\n A[Start] --> B[Done]\n```\n\n```cpp title="main.cpp"\nint main() { return 0; }\n```\n\n<div data-keep="yes">Preserved source.</div>\n\n{/* keep comment */}\n';
let dev;
let browser;
let created = false;
let logs = '';
let temporaryWorkspace;
let fixtureRoot = pagesDir();
try {
  let origin = process.env.CMS_BASE_URL;
  if (!origin) {
    const portFinder = createServer();
    await new Promise((resolve) => portFinder.listen(0, '127.0.0.1', resolve));
    const port = portFinder.address().port;
    await new Promise((resolve) => portFinder.close(resolve));
    origin = `http://127.0.0.1:${port}`;
    temporaryWorkspace = await mkdtemp(path.join(os.tmpdir(), 'notes-ui-'));
    fixtureRoot = path.join(temporaryWorkspace, 'pages');
    await mkdir(fixtureRoot);
    dev = spawn(
      process.execPath,
      ['--import', 'tsx', 'scripts/notes-server.ts'],
      {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          WORKSPACE_DIR: temporaryWorkspace,
          PUBLICATION_DIR: path.join(temporaryWorkspace, 'publications'),
          NOTES_PORT: String(port),
        },
      }
    );
    const log = (chunk) => {
      logs = (logs + chunk).slice(-12000);
    };
    dev.stdout.on('data', log);
    dev.stderr.on('data', log);
  }
  assert(
    ['127.0.0.1', 'localhost'].includes(new URL(origin).hostname),
    'CMS verification requires a local server'
  );
  const deadline = Date.now() + 60000;
  while (true) {
    try {
      if ((await fetch(`${origin}/api/cms/posts`)).ok) break;
    } catch {
      /* Wait for our dev server. */
    }
    if (Date.now() > deadline || (dev && dev.exitCode !== null))
      throw new Error(`Dev server unavailable: ${logs}`);
    await delay(250);
  }
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const response = await page.request.post(`${origin}/api/cms/post`, {
    data: {
      path: file,
      frontmatter: { title: 'CMS knowledge verification', published: false },
      markdown: source,
    },
  });
  assert(response.ok(), await response.text());
  created = true;
  const read = async () =>
    (
      await (
        await page.request.get(
          `${origin}/api/cms/post?path=${encodeURIComponent(file)}`
        )
      ).json()
    ).post;
  const initial = await read();
  const waitSaved = async (predicate) => {
    const timeout = Date.now() + 12000;
    while (Date.now() < timeout) {
      const post = await read();
      if (predicate(post)) {
        await page.getByText('筆記已儲存', { exact: true }).waitFor();
        return post;
      }
      await delay(150);
    }
    throw new Error(
      `Expected auto-save was not observed; ${(await read()).markdown.slice(0, 450)}; ${await page.locator('.cms-error').allTextContents()}`
    );
  };
  const visual = async () => {
    const button = page
      .getByRole('button', { name: '視覺編輯', exact: true })
      .first();
    if (await button.isEnabled()) await button.click();
    await page.locator('[data-knowledge="callout"]').first().waitFor();
  };

  await page.goto(`${origin}/cms?path=${encodeURIComponent(file)}`);
  await page
    .getByLabel('MDX 原始碼', { exact: true })
    .waitFor({ state: 'attached' });
  await page.waitForFunction(
    (expected) =>
      document.querySelector('[aria-label="MDX 原始碼"]')?.value === expected,
    initial.markdown
  );
  await visual();
  await page.locator('.cms-mermaid-preview svg').waitFor();
  await delay(1200);
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Loading/preview must not save or rewrite MDX'
  );
  assert.equal(await page.locator('[data-knowledge="callout"]').count(), 2);

  await page
    .getByLabel('Callout 標題', { exact: true })
    .first()
    .fill('Updated warning');
  await waitSaved((post) =>
    post.markdown.includes('> [!WARNING] Updated warning')
  );
  const paragraph = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Original bold paragraph.' })
    .first();
  await paragraph.click();
  await page.keyboard.press('Home');
  await page.keyboard.insertText('Edited ');
  const changed = await waitSaved((post) =>
    post.markdown.includes('Edited Original')
  );
  assert(
    changed.markdown.includes(
      '<div data-keep="yes">Preserved source.</div>\n\n{/* keep comment */}'
    )
  );
  assert(
    changed.markdown.includes(
      '```cpp title="main.cpp"\nint main() { return 0; }\n```'
    )
  );
  await page.locator('.cms-block-tools > summary').click();
  await page.getByRole('button', { name: '撤銷', exact: true }).click();
  await waitSaved((post) => !post.markdown.includes('Edited Original'));
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await waitSaved((post) => post.markdown.includes('Edited Original'));

  const mermaid = page.getByLabel('Mermaid 原始碼', { exact: true });
  await mermaid.fill('graph TD\n A[Updated] --> B[Done]');
  await waitSaved((post) => post.markdown.includes('A[Updated]'));
  await page
    .locator('.cms-mermaid-preview svg')
    .filter({ hasText: 'Updated' })
    .waitFor();
  await mermaid.fill('graph TD\n A[');
  await page.getByRole('status').filter({ hasText: '圖表無法預覽' }).waitFor();
  await mermaid.fill('graph TD\n A[Updated] --> B[Done]');
  await page.locator('.cms-mermaid-preview svg').waitFor();
  await waitSaved((post) => post.markdown.includes('A[Updated]'));

  const raw = page.locator('[data-knowledge="source"] textarea').nth(2);
  const rawBefore = await raw.inputValue();
  const valid = await read();
  await raw.fill('<Broken');
  await page.getByRole('alert').waitFor();
  await delay(1200);
  assert.equal(
    (await read()).revision,
    valid.revision,
    'Invalid raw MDX must not replace valid disk content'
  );
  await page.reload();
  await page.getByRole('alert').waitFor();
  const sourceEditor = page.getByLabel('MDX 原始碼', { exact: true });
  assert(
    (await sourceEditor.inputValue()).includes('<Broken'),
    'Invalid unsaved source must survive reload'
  );
  await sourceEditor.fill(valid.markdown);
  await page.waitForFunction(() => !document.querySelector('[role="alert"]'));
  await waitSaved((post) => post.markdown === valid.markdown);
  await visual();
  assert.equal(
    await page
      .locator('[data-knowledge="source"] textarea')
      .nth(2)
      .inputValue(),
    rawBefore
  );

  await page
    .locator('summary')
    .filter({ hasText: '頁面連結與反向連結' })
    .click();
  const select = page.getByLabel('插入頁面連結', { exact: true });
  const targetId = await select.locator('option').nth(1).getAttribute('value');
  await select.selectOption(targetId);
  await waitSaved((post) => post.markdown.includes(`(page:${targetId})`));
  const targetLink = page.locator('.yoopta-editor a[href^="page:"]').first();
  assert((await targetLink.getAttribute('href')).startsWith('page:'));

  // The official preview must resolve shared Callout components and page links.
  const preview = await browser.newPage();
  await preview.goto(`${origin}${valid.previewUrl}`);
  assert.equal(await preview.locator('vite-error-overlay').count(), 0);
  await preview.getByText('Updated warning', { exact: true }).waitFor();
  assert.equal(await preview.locator('.prose a[href^="page:"]').count(), 0);
  await preview
    .locator('.prose a[href^="/preview?"]')
    .waitFor({ timeout: 12000 });
  assert.equal(await preview.locator('.prose a[href^="/preview?"]').count(), 1);
  assert.deepEqual(errors, []);
  console.log(
    'CMS knowledge: lossless load, rich Callouts, Mermaid/errors, page links, autosave, undo/redo, invalid-source recovery and official preview OK'
  );
} finally {
  await browser?.close();
  if (created) await unlink(path.join(fixtureRoot, file));
  if (dev && dev.exitCode === null && dev.signalCode === null) {
    const stopped = new Promise((resolve) => dev.once('exit', resolve));
    dev.kill('SIGTERM');
    await stopped;
  }
  if (temporaryWorkspace)
    await rm(temporaryWorkspace, { recursive: true, force: true });
}
