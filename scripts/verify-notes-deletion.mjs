import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from './lib/firefox-no-service-worker.mjs';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-deletion-'));
let server, browser;
const source = `Start **bold** text.

![standalone](picture.svg)

After image.

~~~js
const keep = 1;
~~~

After code.

> [!NOTE] Keep callout
> Body text.

<ImageGrid columns="2">

<ImageGridItem title="Left">

![left](picture.svg)

</ImageGridItem>

<ImageGridItem title="Right">

![right](picture.svg)

</ImageGridItem>

</ImageGrid>

End paragraph.
`;

try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
  await writeFile(
    path.join(root, 'pages/picture.svg'),
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="160"><rect width="400" height="160" fill="silver" /></svg>'
  );
  const finder = createServer();
  await new Promise((resolve) => finder.listen(0, '127.0.0.1', resolve));
  const port = finder.address().port;
  await new Promise((resolve) => finder.close(resolve));
  const origin = `http://127.0.0.1:${port}`;
  server = spawn(
    process.execPath,
    ['--import', 'tsx', 'scripts/notes-server.ts'],
    {
      env: {
        ...process.env,
        WORKSPACE_DIR: root,
        PUBLICATION_DIR: path.join(root, 'publications'),
        NOTES_PORT: String(port),
        NOTES_HOST: '127.0.0.1',
      },
      stdio: 'pipe',
    }
  );
  let logs = '';
  server.stderr.on('data', (chunk) => {
    logs += chunk;
  });
  for (let i = 0; ; i++) {
    try {
      if ((await fetch(`${origin}/api/workspace/pages`)).ok) break;
    } catch {}
    if (i > 160) throw new Error(logs);
    await delay(100);
  }
  const api = async (route, body) => {
    const response = await fetch(`${origin}/api/workspace/${route}`, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json' },
      body: body && JSON.stringify(body),
    });
    assert(response.ok, await response.clone().text());
    return response.json();
  };
  const initial = (
    await api('page', {
      path: 'deletion.mdx',
      frontmatter: { title: 'Deletion verification', workspaceId: 'personal' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=deletion.mdx')).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const note = await read();
      if (predicate(note.markdown)) return note;
      if (i > 120) throw new Error(`Save not observed: ${note.markdown}`);
      await delay(100);
    }
  };
  browser = withoutServiceWorker(
    await (process.env.DELETION_BROWSER === 'firefox'
      ? firefox
      : chromium
    ).launch()
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/app?workspace=personal&path=deletion.mdx`);
  await page.locator('[data-knowledge="image"]').first().waitFor();
  const paragraph = (text) =>
    page
      .locator('[data-element-type="paragraph"]')
      .filter({ hasText: text })
      .first();
  const atEdge = async (text, end = false) => {
    const element = paragraph(text);
    await element.click();
    await page.keyboard.press(
      process.platform === 'darwin'
        ? end
          ? 'Meta+ArrowRight'
          : 'Meta+ArrowLeft'
        : end
          ? 'End'
          : 'Home'
    );
    await delay(100);
    if (!end)
      assert.equal(
        await page.evaluate(() => window.getSelection()?.anchorOffset),
        0,
        'Caret must be at the actual text start'
      );
  };
  // The selection bar can cover a low block, so hovering may scroll the page.
  // The upstream handle hides on scroll until the pointer moves again, as it
  // would under a real hand; nudge it inside the same block.
  const hoverBlock = async (text) => {
    const element = paragraph(text);
    await element.hover();
    const box = await element.boundingBox();
    await page.mouse.move(box.x + box.width / 2 + 2, box.y + box.height / 2);
    await delay(180);
  };
  const restore = async () => {
    await page.keyboard.press('ControlOrMeta+z');
    await saved((body) => body === initial.markdown);
  };
  await atEdge('After image.');
  await page.keyboard.press('Backspace');
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 1);
  assert.equal((await read()).markdown, initial.markdown);
  await page.keyboard.press('Delete');
  await saved((body) => !body.includes('![standalone]'));
  assert((await read()).markdown.includes('After image.'));
  await restore();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => !body.includes('![standalone]'));
  await restore();
  await atEdge('After code.');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Escape');
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 0);
  assert.equal((await read()).markdown, initial.markdown);
  await page.keyboard.press('Backspace');
  await page.keyboard.press('Backspace');
  await saved((body) => !body.includes('const keep'));
  assert((await read()).markdown.includes('After code.'));
  await restore();
  const image = page.locator('[data-knowledge="image"]').first();
  await image.hover();
  await image.getByRole('button', { name: '刪除圖片', exact: true }).click();
  await saved((body) => !body.includes('![standalone]'));
  await restore();
  const cells = page.locator('.cms-image-cell');
  await cells.first().hover();
  await cells
    .first()
    .getByRole('button', { name: '刪除圖片', exact: true })
    .click();
  await saved((body) => !body.includes('title="Left"'));
  assert((await read()).markdown.includes('![right](picture.svg)'));
  assert.equal(await cells.count(), 1);
  assert(
    (await cells.first().boundingBox()).width >
      (await page.locator('.cms-image-gallery').boundingBox()).width * 0.95
  );
  await restore();
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => !body.includes('title="Left"'));
  await cells.first().hover();
  await cells
    .first()
    .getByRole('button', { name: '刪除圖片', exact: true })
    .click();
  await saved((body) => !body.includes('<ImageGrid'));
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body.includes('title="Right"'));
  await restore();
  await hoverBlock('Start bold text.');
  // The block handle selects the block and opens its menu; Esc closes only
  // the menu. Shift+click on another handle extends the selection.
  await page.getByRole('button', { name: '區塊選單', exact: true }).click();
  await page.getByRole('menu', { name: '區塊操作' }).waitFor();
  await page.keyboard.press('Escape');
  await page
    .getByRole('menu', { name: '區塊操作' })
    .waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 1);
  await hoverBlock('After code.');
  await page
    .getByRole('button', { name: '區塊選單', exact: true })
    .click({ modifiers: ['Shift'] });
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 5);
  await page.keyboard.press('Delete');
  await saved(
    (body) => !body.includes('Start') && !body.includes('After code.')
  );
  assert((await read()).markdown.includes('Keep callout'));
  assert((await read()).markdown.includes('<ImageGrid'));
  await restore();
  await hoverBlock('Start bold text.');
  // The block handle selects the block and opens its menu; Esc closes only
  // the menu. Shift+click on another handle extends the selection.
  await page.getByRole('button', { name: '區塊選單', exact: true }).click();
  await page.getByRole('menu', { name: '區塊操作' }).waitFor();
  await page.keyboard.press('Escape');
  await page
    .getByRole('menu', { name: '區塊操作' })
    .waitFor({ state: 'detached' });
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 1);
  await hoverBlock('End paragraph.');
  await page
    .getByRole('button', { name: '區塊選單', exact: true })
    .click({ modifiers: ['Shift'] });
  await page.keyboard.press('Backspace');
  await saved((body) => !body.trim());
  assert.equal(
    await page.locator('[data-element-type="paragraph"]').count(),
    1,
    'Deleting all leaves an editable paragraph'
  );
  await restore();
  // Gutter drag uses the upstream rectangle selector, separately from text drag.
  const surface = await page.locator('.cms-context-surface').boundingBox();
  const firstBox = await paragraph('Start bold text.').boundingBox(),
    lastBox = await paragraph('After image.').boundingBox();
  await page.mouse.move(surface.x + 4, firstBox.y + 2);
  await page.mouse.down();
  await page.mouse.move(firstBox.x + 100, lastBox.y + lastBox.height - 2, {
    steps: 18,
  });
  await page.mouse.up();
  assert.equal(await page.locator('[data-block-selected="true"]').count(), 3);
  await page.keyboard.press('Delete');
  await saved(
    (body) => !body.includes('Start') && !body.includes('After image.')
  );
  await restore();
  // An actual native text drag crosses an image and leaves both unselected ends.
  const selectionPoint = async (text, start, end) =>
    paragraph(text).evaluate(
      (element, { text, start, end }) => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const index = node.textContent.indexOf(text);
          if (index < 0) continue;
          const range = document.createRange();
          range.setStart(node, index + start);
          range.setEnd(node, index + end);
          const box = range.getBoundingClientRect();
          return { x: box.x + 0.5, y: box.y + box.height / 2 };
        }
        throw new Error('Missing text');
      },
      { text, start, end }
    );
  await paragraph('Start bold text.').scrollIntoViewIfNeeded();
  const end = await selectionPoint('After image.', 6, 7);
  // Start after "Start ", using its first text leaf; preserve that prefix.
  const prefixPoint = await paragraph('Start bold text.').evaluate(
    (element) => {
      const node = element.querySelector('[data-slate-string]')?.firstChild;
      const range = document.createRange();
      range.setStart(node, 6);
      range.setEnd(node, 6);
      const box = range.getBoundingClientRect();
      return { x: box.x, y: box.y + box.height / 2 };
    }
  );
  await page.mouse.move(prefixPoint.x, prefixPoint.y);
  await page.mouse.down();
  await page.mouse.move(end.x, end.y, { steps: 20 });
  await page.mouse.up();
  await page.keyboard.press('Backspace');
  await saved((body) => !body.includes('![standalone]'));
  assert((await read()).markdown.includes('Start '));
  assert((await read()).markdown.includes('image.'));
  assert((await read()).markdown.includes('const keep'));
  await restore();
  await page.locator('.cms-code-block').hover();
  await page
    .getByRole('button', { name: '刪除程式碼區塊', exact: true })
    .click();
  await saved((body) => !body.includes('const keep'));
  await restore();
  // Backspace in the native code input edits the code, never its containing block.
  const input = page.locator('.cms-code-canvas textarea').first();
  await input.fill('const keep = 12;');
  await saved((body) => body.includes('12;'));
  await input.press('End');
  await input.press('Backspace');
  await saved(
    (body) => body.includes('const keep = 12') && !body.includes('12;')
  );
  assert.equal(await page.locator('.cms-code-block').count(), 1);
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/deletion-desktop.png' });
  if (process.env.DELETION_BROWSER !== 'firefox') {
    const mobile = await browser.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    await mobile.goto(`${origin}/app?workspace=personal&path=deletion.mdx`);
    const mobileCells = mobile.locator('.cms-image-cell');
    await mobileCells.first().scrollIntoViewIfNeeded();
    await mobileCells
      .first()
      .getByRole('button', { name: '刪除圖片', exact: true })
      .tap();
    await saved((body) => !body.includes('title="Left"'));
    assert.equal(await mobileCells.count(), 1);
    await mobile.screenshot({ path: 'agent-screenshots/deletion-mobile.png' });
    await mobile.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    'Deletion: atomic boundaries, direct image removal, individual grid cells, final image, multiple blocks, partial cross-block text, history and input protection passed.'
  );
} catch (error) {
  if (browser)
    console.log(
      (
        await browser.contexts()[0].pages()[0].locator('body').innerText()
      ).slice(-5000)
    );
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
