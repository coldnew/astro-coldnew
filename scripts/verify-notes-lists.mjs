import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { createServer } from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium } from 'playwright';

const root = await mkdtemp(path.join(os.tmpdir(), 'notes-lists-'));
let server, browser;
const source =
  'A [direct link](https://example.com "Direct title") and [reference][docs].\n\n- First **bold** [item link](https://example.com/item)\n  - Nested item\n- Second item\n\n3. Ordered first\n4. Ordered second\n\n- [x] Complete\n- [ ] Pending\n\n[docs]: https://example.com/docs "Reference title"\n\n<div data-keep="yes">Preserved component</div>\n';
try {
  await mkdir(path.join(root, 'pages'), { recursive: true });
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
      path: 'lists.mdx',
      frontmatter: { title: 'Lists and links', workspaceId: 'personal' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=lists.mdx')).post;
  const saved = async (predicate) => {
    for (let i = 0; ; i++) {
      const note = await read();
      if (predicate(note.markdown)) return note;
      if (i > 120) throw new Error(`Save not observed: ${note.markdown}`);
      await delay(100);
    }
  };
  browser = await chromium.launch();
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(`${origin}/app?workspace=personal&path=lists.mdx`);
  await page.locator('[data-element-type="bulleted-list"]').first().waitFor();
  await delay(1200);
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Native list/link load must not rewrite MDX'
  );
  assert.equal(
    await page.locator('[data-element-type="bulleted-list"]').count(),
    3
  );
  assert.equal(
    await page.locator('[data-element-type="numbered-list"]').count(),
    2
  );
  assert.equal(
    await page.locator('[data-element-type="todo-list"]').count(),
    2
  );
  assert.deepEqual(
    await page.locator('.cms-numbered-item .cms-list-marker').allTextContents(),
    ['3.', '4.']
  );
  const parentBounds = await page
    .locator('[data-element-type="bulleted-list"]')
    .filter({ hasText: 'First bold' })
    .boundingBox();
  const nestedBounds = await page
    .locator('[data-element-type="bulleted-list"]')
    .filter({ hasText: 'Nested item' })
    .boundingBox();
  assert(
    nestedBounds.x >= parentBounds.x + 20,
    'Nested list depth must be visible'
  );
  for (const [label, url] of [
    ['direct link', 'https://example.com'],
    ['reference', 'https://example.com/docs'],
    ['item link', 'https://example.com/item'],
  ])
    assert.equal(
      await page
        .getByRole('link', { name: label, exact: true })
        .getAttribute('href'),
      url
    );
  assert.equal(
    await page.locator('.cms-knowledge-source[data-source-kind="raw"]').count(),
    1,
    'Only custom JSX remains raw'
  );
  const item = page
    .locator('[data-element-type="bulleted-list"]')
    .filter({ hasText: 'Second item' });
  await item.click();
  await page.keyboard.press('End');
  await page.keyboard.type(' edited');
  await saved((body) => body.includes('Second item edited'));
  assert(
    (await read()).markdown.includes('[item link](https://example.com/item)')
  );
  // Native Enter creates another list item and serializer joins it into the list.
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => {
    const items = document.querySelectorAll(
      '[data-element-type="bulleted-list"]'
    );
    return (
      items.length === 4 && items[3].contains(window.getSelection()?.anchorNode)
    );
  });
  await page.keyboard.type('New native item');
  await saved((body) => body.includes('New native item'));
  assert.equal(
    await page.locator('[data-element-type="bulleted-list"]').count(),
    4
  );
  // Native indentation is represented by block depth and survives a save/reload.
  await page.keyboard.press('Tab');
  await saved((body) => /\n {2,}[-*] New native item/.test(body));
  await page.keyboard.press('Shift+Tab');
  await saved((body) => /\n[-*] New native item/.test(body));
  const pending = page
    .locator('[data-element-type="todo-list"]')
    .filter({ hasText: 'Pending' });
  await pending.getByRole('button').click();
  await saved((body) => body.includes('[x] Pending'));
  await page.locator('.cms-block-tools > summary').click();
  await page.getByRole('button', { name: '撤銷', exact: true }).click();
  await saved((body) => body.includes('[ ] Pending'));
  await page.getByRole('button', { name: '重做', exact: true }).click();
  await saved((body) => body.includes('[x] Pending'));
  await page.reload();
  await page.getByRole('link', { name: 'reference', exact: true }).waitFor();
  assert.deepEqual(
    await page.locator('.cms-numbered-item .cms-list-marker').allTextContents(),
    ['3.', '4.']
  );
  assert(
    (await read()).markdown.includes(
      '<div data-keep="yes">Preserved component</div>'
    )
  );
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/native-lists-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert(
    await page
      .locator('.cms-main')
      .evaluate((element) => element.scrollWidth <= element.clientWidth + 1)
  );
  await page.screenshot({ path: 'agent-screenshots/native-lists-mobile.png' });
  const preview = await browser.newPage();
  await preview.goto(
    `${origin}/preview?page=${encodeURIComponent(initial.id)}`
  );
  await preview.getByRole('link', { name: 'reference', exact: true }).waitFor();
  assert.equal(await preview.locator('.prose ol').getAttribute('start'), '3');
  assert.deepEqual(errors, []);
  console.log(
    'Native lists: lossless import, nested bullets, ordered starts, tasks, inline/reference links, Enter/Tab, undo/redo, reload and mobile passed.'
  );
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page)
      console.log((await page.locator('body').innerText()).slice(-4000));
  }
  throw error;
} finally {
  await browser?.close();
  server?.kill('SIGTERM');
  await rm(root, { recursive: true, force: true });
}
