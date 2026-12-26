import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, unlink } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';
import { pagesDir } from '../workspace/workspace-paths.mjs';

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
    // The desktop top bar hides the button for the mode already shown.
    const button = page.locator('.cms-tabs button[title="視覺編輯"]');
    if ((await button.getAttribute('aria-pressed')) !== 'true')
      await button.click();
    await page.locator('[data-knowledge="callout"]').first().waitFor();
  };

  await page.goto(`${origin}/cms?path=${encodeURIComponent(file)}`);
  await page
    .getByLabel('MDX 原始碼', { exact: true })
    .waitFor({ state: 'attached' });
  await page.waitForFunction(
    (expected) =>
      Number(
        document.querySelector('.cms-mdx-source')?.dataset.documentLength
      ) === expected.length,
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
  assert.equal(await page.locator('.cms-callout-icon svg').count(), 2);
  assert.equal(
    await page.locator('.cms-callout-icon svg.lucide-triangle-alert').count(),
    1
  );
  assert.equal(
    await page.locator('.cms-callout-icon svg.lucide-info').count(),
    1
  );

  // Compare the same source through the production MDX renderer and Yoopta.
  const readingPreview = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  await readingPreview.goto(
    `${origin}/preview?page=${encodeURIComponent(initial.id)}`
  );
  const metrics = (locator) =>
    locator.evaluate((element) => {
      const style = getComputedStyle(element);
      return Object.fromEntries(
        [
          'fontSize',
          'lineHeight',
          'fontWeight',
          'marginTop',
          'marginBottom',
        ].map((key) => [key, style[key]])
      );
    });
  assert.deepEqual(
    await metrics(page.locator('[data-element-type="heading-two"]').first()),
    await metrics(readingPreview.locator('.prose h2').first()),
    'Heading typography matches published renderer'
  );
  assert.deepEqual(
    await metrics(page.locator('[data-element-type="paragraph"]').first()),
    await metrics(readingPreview.locator('.prose > p').first()),
    'Paragraph typography matches published renderer'
  );
  const calloutMetrics = (locator) =>
    locator.evaluate((element) => {
      const style = getComputedStyle(element);
      return Object.fromEntries(
        [
          'backgroundColor',
          'color',
          'paddingTop',
          'paddingLeft',
          'borderLeftWidth',
          'borderLeftColor',
          'borderRadius',
          'gap',
        ].map((key) => [key, style[key]])
      );
    });
  assert.deepEqual(
    await calloutMetrics(page.locator('.note-callout').first()),
    await calloutMetrics(readingPreview.locator('.note-callout').first()),
    'Callout uses shared published appearance'
  );
  assert.equal(
    await page.locator('.cms-callout-settings[open]').count(),
    0,
    'Reading surface has no expanded settings form'
  );
  assert.equal(
    await page
      .locator('.cms-source-content')
      .filter({ has: page.getByLabel('Mermaid 原始碼', { exact: true }) })
      .getAttribute('open'),
    null
  );
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({
    path: 'agent-screenshots/reading-editor-desktop.png',
  });
  await readingPreview.screenshot({
    path: 'agent-screenshots/reading-preview-desktop.png',
  });
  const gap = async (locator) => {
    const first = await locator.nth(0).boundingBox();
    const second = await locator.nth(1).boundingBox();
    return Math.round(second.y - first.y - first.height);
  };
  assert.equal(
    await gap(page.locator('.note-callout')),
    await gap(readingPreview.locator('.note-callout')),
    'Adjacent callout spacing matches published renderer'
  );
  await readingPreview.close();

  // Right-click acts on the pointed block, independent of the prior caret.
  const rightTarget = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Original bold paragraph.' })
    .first();
  await page
    .locator('[data-knowledge="callout"] .cms-knowledge-body')
    .first()
    .click();
  await rightTarget.click({ button: 'right' });
  const contextMenu = page.getByRole('menu', { name: '區塊操作' });
  await contextMenu.waitFor();
  assert(
    await contextMenu
      .getByRole('menuitem', { name: '複製區塊', exact: true })
      .isVisible()
  );
  await page.keyboard.press('End');
  assert.equal(
    await page.evaluate(() => document.activeElement?.textContent),
    '刪除區塊'
  );
  await page.keyboard.press('Escape');
  await contextMenu.waitFor({ state: 'detached' });
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Opening and dismissing context menu must not save'
  );
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await rightTarget.click({ button: 'right' });
  await contextMenu
    .getByRole('menuitem', { name: '複製區塊原始碼', exact: true })
    .click();
  for (let i = 0; ; i++) {
    if (
      (await page.evaluate(() => navigator.clipboard.readText())).includes(
        'Original **bold** paragraph.'
      )
    )
      break;
    if (i > 50) throw new Error('Context copy failed');
    await delay(20);
  }
  await rightTarget.click({ button: 'right' });
  await contextMenu
    .getByRole('menuitem', { name: '複製區塊', exact: true })
    .click();
  await waitSaved(
    (post) => post.markdown.split('Original **bold** paragraph.').length === 3
  );
  const duplicate = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Original bold paragraph.' })
    .last();
  await duplicate.click({ button: 'right' });
  await contextMenu
    .getByRole('menuitem', { name: '刪除區塊', exact: true })
    .click();
  await waitSaved((post) => post.markdown === source);
  await rightTarget.click();
  await page.keyboard.press('Shift+F10');
  await contextMenu.waitFor();
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 390, height: 844 });
  await rightTarget.click({ button: 'right' });
  await contextMenu.waitFor();
  const menuRect = await contextMenu.boundingBox();
  assert(
    menuRect &&
      menuRect.x >= 0 &&
      menuRect.x + menuRect.width <= 390 &&
      menuRect.y + menuRect.height <= 844
  );
  await page.keyboard.press('Escape');
  await rightTarget.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    isPrimary: true,
    clientX: 150,
    clientY: 200,
  });
  await rightTarget.dispatchEvent('pointermove', {
    pointerType: 'touch',
    isPrimary: true,
    clientX: 180,
    clientY: 200,
  });
  await delay(700);
  assert.equal(
    await contextMenu.count(),
    0,
    'Touch scrolling must not open a menu'
  );
  await rightTarget.dispatchEvent('pointerdown', {
    pointerType: 'touch',
    isPrimary: true,
    clientX: 150,
    clientY: 200,
  });
  await delay(750);
  assert.equal(
    await contextMenu.count(),
    0,
    'Text long press belongs to native selection even at 390px'
  );
  await rightTarget.dispatchEvent('pointerup', {
    pointerType: 'touch',
    isPrimary: true,
  });
  // A real mouse context menu remains available in a narrow desktop window.
  await rightTarget.click({ button: 'right' });
  await contextMenu.waitFor();
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/block-context-mobile.png' });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await rightTarget.click({ button: 'right' });
  await contextMenu.waitFor();
  await page.screenshot({
    path: 'agent-screenshots/block-context-desktop.png',
  });
  await page.keyboard.press('Escape');

  await page.getByLabel('Callout 設定', { exact: true }).first().click();
  await page
    .getByLabel('Callout 標題', { exact: true })
    .first()
    .fill('Updated warning');
  await waitSaved((post) =>
    post.markdown.includes('> [!WARNING] Updated warning')
  );
  const code = page.locator('.cms-code-block').first();
  const codeInput = code.getByRole('textbox', {
    name: '程式碼內容',
    exact: true,
  });
  await code.locator('pre code span[style]').first().waitFor();
  const longCode = `const value = 123;\n// ${'long-line-'.repeat(100)}\n`;
  await codeInput.fill(longCode);
  await waitSaved((post) => post.markdown.includes('const value = 123;'));
  await page.locator('.cms-block-tools > summary').click();
  await page.getByRole('button', { name: '撤銷', exact: true }).click();
  await waitSaved((post) => !post.markdown.includes('const value = 123;'));
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await waitSaved((post) => post.markdown.includes('const value = 123;'));
  await page.locator('.cms-block-tools > summary').click();
  await code
    .getByLabel('程式碼語言', { exact: true })
    .selectOption('javascript');
  await waitSaved((post) =>
    post.markdown.includes('```javascript title="main.cpp"')
  );
  await codeInput.focus();
  await codeInput.evaluate((element) => element.setSelectionRange(0, 0));
  await codeInput.press('Tab');
  await page.waitForFunction(() =>
    document
      .querySelector('.cms-code-canvas textarea')
      ?.value.startsWith('  const')
  );
  await codeInput.press('Shift+Tab');
  await page.waitForFunction(() =>
    document
      .querySelector('.cms-code-canvas textarea')
      ?.value.startsWith('const')
  );
  await page
    .context()
    .grantPermissions(['clipboard-read', 'clipboard-write'], { origin });
  await code.hover();
  await code.getByRole('button', { name: '複製程式碼', exact: true }).click();
  assert.equal(
    await page.evaluate(() => navigator.clipboard.readText()),
    await codeInput.inputValue()
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await code.scrollIntoViewIfNeeded();
  assert(
    await codeInput.evaluate(
      (element) => element.scrollWidth > element.clientWidth
    ),
    'Long code scrolls horizontally'
  );
  await code
    .getByRole('button', { name: '程式碼自動換行', exact: true })
    .click();
  await page.waitForFunction(() => {
    const element = document.querySelector('.cms-code-canvas textarea');
    return element.scrollWidth <= element.clientWidth + 1;
  });
  const codeBounds = await code.boundingBox();
  assert(
    codeBounds.x >= 0 && codeBounds.x + codeBounds.width <= 390,
    'Code canvas fits mobile'
  );
  await code
    .getByRole('button', { name: '程式碼自動換行', exact: true })
    .click();
  await page.setViewportSize({ width: 1440, height: 1000 });
  await codeInput.fill('int main() { return 0; }');
  await code.getByLabel('程式碼語言', { exact: true }).selectOption('cpp');
  await waitSaved((post) =>
    post.markdown.includes(
      '```cpp title="main.cpp"\nint main() { return 0; }\n```'
    )
  );
  const paragraph = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Original bold paragraph.' })
    .first();
  await paragraph.click();
  await paragraph.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    range.collapse(true);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
  });
  await page.evaluate(
    () =>
      new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )
  );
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

  await page
    .locator('.cms-knowledge-source')
    .filter({ has: page.getByLabel('Mermaid 原始碼', { exact: true }) })
    .locator('summary')
    .click();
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
    (await sourceEditor.innerText()).includes('<Broken'),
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

  await page.getByRole('button', { name: '頁面設定', exact: true }).click();
  await page.locator('summary').filter({ hasText: '頁面連結' }).click();
  const select = page.getByLabel('插入頁面連結', { exact: true });
  const targetId = await select.locator('option').nth(1).getAttribute('value');
  await select.selectOption(targetId);
  await waitSaved((post) => post.markdown.includes(`(page:${targetId})`));
  const targetLink = page.locator('.yoopta-editor a[href^="page:"]').first();
  assert((await targetLink.getAttribute('href')).startsWith('page:'));

  // Check actual editor modes, not just the document's clipped scroll width.
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  for (const width of [320, 390, 600, 768, 900, 1023, 1024, 1280, 1440]) {
    await page.setViewportSize({ width, height: 740 });
    for (const [label, mode] of [
      ['編輯', 'write'],
      ['分割', 'split'],
      ['預覽', 'preview'],
    ]) {
      await page.getByRole('button', { name: label, exact: true }).click();
      const grid = page.locator(`.cms-markdown-grid.${mode}`);
      await grid.waitFor();
      const sourceVisible = await grid.locator('.cms-source-host').isVisible();
      const previewVisible = await grid.locator('.cms-preview').isVisible();
      assert.equal(
        sourceVisible,
        mode !== 'preview',
        `${width}px ${mode} source`
      );
      assert.equal(
        previewVisible,
        mode !== 'write',
        `${width}px ${mode} preview`
      );
      const bounds = await grid.boundingBox();
      assert(
        bounds.x >= 0 && bounds.x + bounds.width <= width + 1,
        `${width}px editor fits`
      );
      if (mode === 'split' && bounds.width <= 700) {
        const sourceBox = await grid.locator('.cms-source-host').boundingBox();
        const previewBox = await grid.locator('.cms-preview').boundingBox();
        assert(
          previewBox.y >= sourceBox.y + sourceBox.height - 1,
          `${width}px stacked split`
        );
      }
    }
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const menuBounds = await page.locator('#note-page-settings').boundingBox();
    assert(
      menuBounds.x >= 0 && menuBounds.x + menuBounds.width <= width + 1,
      `${width}px page menu fits`
    );
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#note-page-settings').isVisible(), false);
    // Narrow screens get navigation, actions and a readable save-status row;
    // wider screens retain one row. Presence may add a separate status row.
    assert(
      (await page.locator('.cms-topbar').boundingBox()).height <=
        (width <= 640 ? 120 : 52),
      `${width}px top bar rows`
    );
  }
  await page.setViewportSize({ width: 390, height: 500 });
  const toggle = page.getByRole('button', {
    name: '開啟筆記側欄',
    exact: true,
  });
  await toggle.click();
  const drawer = page.getByRole('dialog', { name: '筆記導覽' });
  await drawer.waitFor();
  assert.equal(
    await page.evaluate(() => document.body.style.overflow),
    'hidden'
  );
  await page.keyboard.press('Shift+Tab');
  assert(
    await drawer.evaluate((element) =>
      element.contains(document.activeElement)
    ),
    'Focus stays in drawer'
  );
  await page.keyboard.press('Escape');
  await drawer.waitFor({ state: 'hidden' });
  assert(
    await toggle.evaluate((element) => element === document.activeElement),
    'Close restores focus'
  );
  await toggle.click();
  await page.getByRole('button', { name: '關閉筆記導覽', exact: true }).click();
  await page.locator('.cms-sidebar').waitFor({ state: 'hidden' });
  await toggle.click();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.waitForFunction(() => document.body.style.overflow !== 'hidden');
  await visual();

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
  const insertAt = page
    .locator('[data-element-type="paragraph"]')
    .filter({ hasText: 'Original bold paragraph.' })
    .first();
  // "/" opens the menu at the start of a line (right after "." it stays a
  // plain slash): a click at the end of the line, Enter, then "/".
  const lineEnd = await insertAt
    .locator('[data-slate-string]')
    .last()
    .boundingBox();
  await page.mouse.click(
    lineEnd.x + lineEnd.width - 1,
    lineEnd.y + lineEnd.height / 2
  );
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const node = window.getSelection()?.anchorNode;
    const element = node?.nodeType === 1 ? node : node?.parentElement;
    const block = element?.closest('[data-yoopta-block-id]');
    return Boolean(block) && !block.textContent.replace(/\ufeff/g, '').trim();
  });
  await page.keyboard.type('/');
  await page.locator('.cms-slash-menu').waitFor();
  const slashRows = page.locator('.cms-slash-list button');
  assert.equal(
    await slashRows.count(),
    await slashRows.locator('.cms-slash-icon svg').count(),
    'Every slash command needs an icon'
  );
  for (const title of ['Callout', 'Mermaid', 'MDX source']) {
    const row = slashRows.filter({ hasText: title });
    // Under a loaded machine the menu can appear before its rows settle;
    // a row that never appears still fails, with what the menu showed.
    await row
      .first()
      .waitFor()
      .catch(async (error) => {
        const menu = await page
          .locator('.cms-slash-menu')
          .innerText()
          .catch(() => '(menu gone)');
        throw new Error(`Slash menu has no "${title}" row:\n${menu}`, {
          cause: error,
        });
      });
    assert.equal(await row.locator('.cms-slash-icon svg').count(), 1);
    assert(
      await row.locator('small').innerText(),
      'Custom commands need a description'
    );
  }
  await page.keyboard.type('code');
  await page.locator('.cms-slash-menu').waitFor();
  await page
    .locator('.cms-slash-list button')
    .filter({ hasText: '程式碼區塊' })
    .click();
  const createdCode = page
    .locator('.cms-code-block')
    .filter({ has: page.locator('select option:checked[value="text"]') });
  await createdCode.waitFor();
  await createdCode
    .getByRole('textbox', { name: '程式碼內容', exact: true })
    .fill('new code block');
  await waitSaved(
    (post) =>
      post.markdown.includes('```text\nnew code block\n```') &&
      !post.markdown.includes('/code')
  );
  assert.deepEqual(errors, []);
  console.log(
    'CMS knowledge: lossless load, rich Callouts, highlighted code/language/clipboard/indent/wrap, Mermaid/errors, page links, autosave, undo/redo, invalid-source recovery, official preview, 27 responsive mode cases and mobile drawer keyboard/focus OK'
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
