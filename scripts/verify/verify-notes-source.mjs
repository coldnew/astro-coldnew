import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const harness = await createNotesHarness({
  prefix: 'notes-source-',
  layout: 'legacy',
});
const { origin } = harness;
let browser;
const source = `import React from 'react';

export const data = { title: 'MDX syntax', count: 2 };

## Architecture

Original **bold** paragraph.

<Callout type="info" title={data.title}>

MDX {data.count + 1} and <span data-custom="kept">JSX</span>.

</Callout>

~~~tsx
const item = <Item value={{ nested: true }} />;
~~~

{/* untouched comment */}
`;

try {
  const api = (route, body) => harness.api(route, body);
  const initial = (
    await api('page', {
      path: 'source.mdx',
      frontmatter: { title: 'MDX source editor', workspaceId: 'personal' },
      markdown: source,
    })
  ).post;
  const read = async () => (await api('page?path=source.mdx')).post;
  const saved = (predicate) =>
    harness.saved(initial.id, (post) => predicate(post.markdown));
  const crlfSource = 'First.\r\n\r\n## CRLF\r\n\r\nText.\r\n';
  const crlfInitial = (
    await api('page', {
      path: 'crlf.mdx',
      frontmatter: { title: 'CRLF source', workspaceId: 'personal' },
      markdown: crlfSource,
    })
  ).post;
  browser = withoutServiceWorker(
    await harness.launch(
      process.env.SOURCE_BROWSER === 'firefox' ? firefox : chromium
    )
  );
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1100 },
  });
  const errors = [];
  page.on('pageerror', (error) => {
    errors.push(error.message);
    console.log('PAGEERROR', error.message);
  });
  await page.goto(`${origin}/app?workspace=personal&path=source.mdx`);
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  const editor = page.getByLabel('MDX 原始碼', { exact: true });
  await editor.waitFor();
  await delay(1000);
  assert.equal(
    (await read()).revision,
    initial.revision,
    'Opening source must preserve MDX byte-for-byte'
  );
  assert.equal(await page.locator('.cms-markdown textarea').count(), 0);
  assert(await page.locator('.cm-gutters').count());
  const changed = source.replace('Original **bold**', 'Edited **bold**');
  await editor.fill(changed);
  await saved((body) => body === changed);
  await page.keyboard.press('ControlOrMeta+z');
  await saved((body) => body === source);
  await page.keyboard.press('ControlOrMeta+Shift+z');
  await saved((body) => body === changed);
  await page.getByRole('button', { name: '搜尋／取代', exact: true }).click();
  await page.locator('.cm-search').waitFor();
  await page.locator('.cm-search input[name="search"]').fill('Edited');
  await page.locator('.cm-search input[name="replace"]').fill('Replaced');
  await page.locator('.cm-search button[name="replaceAll"]').click();
  await saved((body) => body === changed.replace('Edited', 'Replaced'));
  await editor.press('Escape');
  await editor.fill('<Ca');
  await page.keyboard.press('Control+Space');
  await page.locator('.cm-tooltip-autocomplete').waitFor();
  await page.keyboard.press('Enter');
  await saved(
    (body) => body.includes('<Callout') && body.includes('</Callout>')
  );
  await editor.fill('const item = 1;');
  await editor.press('ControlOrMeta+a');
  await editor.press('Tab');
  await saved((body) => body.startsWith('  const item'));
  await editor.press('Shift+Tab');
  await saved((body) => body.startsWith('const item'));
  const prior = await read();
  await editor.fill('<Broken');
  await page
    .locator('.cm-lintRange-error, .cm-lintPoint-error')
    .waitFor({ state: 'attached' });
  await delay(900);
  assert.equal(
    (await read()).revision,
    prior.revision,
    'Invalid MDX stays recoverable, not on disk'
  );
  await editor.fill(source);
  await saved((body) => body === source);
  await page.waitForFunction(
    () => !document.querySelector('.cm-lintRange-error, .cm-lintPoint-error')
  );
  await page.getByRole('button', { name: '文件目錄', exact: true }).count();
  await page
    .getByRole('navigation', { name: '文件目錄', exact: true })
    .getByRole('button', { name: 'Architecture', exact: true })
    .click();
  await page.waitForFunction(
    (offset) =>
      Number(
        document.querySelector('.cms-mdx-source')?.dataset.selectionStart
      ) === offset,
    source.indexOf('## Architecture')
  );
  await delay(150);
  await editor.click({ button: 'right', position: { x: 30, y: 20 } });
  await page.getByRole('menu', { name: '文字操作', exact: true }).waitFor();
  await page.getByRole('menuitem', { name: '全選', exact: true }).click();
  await delay(150);
  await editor.click({ button: 'right', position: { x: 30, y: 20 } });
  await page
    .getByRole('menuitem', { name: '刪除選取文字', exact: true })
    .click();
  await saved((body) => body.trim() === '');
  await editor.press('ControlOrMeta+z');
  await saved((body) => body === source);
  await mkdir('agent-screenshots', { recursive: true });
  await page.screenshot({ path: 'agent-screenshots/mdx-source-desktop.png' });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'agent-screenshots/mdx-source-mobile.png' });
  assert(await editor.isVisible());
  assert((await editor.boundingBox()).width <= 390);
  await page.setViewportSize({ width: 1440, height: 1100 });
  await page.locator('[data-page-path="crlf.mdx"] .cms-tree-page').click();
  await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
  await editor.waitFor();
  await editor.press('ControlOrMeta+z');
  await delay(900);
  assert.equal(
    (await api('page?path=crlf.mdx')).post.revision,
    crlfInitial.revision,
    'Fresh document has isolated history'
  );
  await page
    .getByRole('navigation', { name: '文件目錄', exact: true })
    .getByRole('button', { name: 'CRLF', exact: true })
    .click();
  await page.waitForFunction(
    (offset) =>
      Number(
        document.querySelector('.cms-mdx-source')?.dataset.selectionStart
      ) === offset,
    crlfInitial.markdown.indexOf('## CRLF')
  );
  await editor.fill(crlfInitial.markdown.replace('Text.', 'Text edited.'));
  for (let i = 0; ; i++) {
    const current = (await api('page?path=crlf.mdx')).post;
    if (
      current.markdown === crlfInitial.markdown.replace('Text.', 'Text edited.')
    )
      break;
    if (i > 120) throw new Error('CRLF edit did not preserve line endings');
    await delay(100);
  }
  assert.deepEqual(errors, []);
  console.log(
    'MDX source: byte-for-byte ESM/JSX/expressions, history, search/replace, snippets, indent, syntax recovery, TOC, custom context menu and responsive layout passed.'
  );
} catch (error) {
  if (browser) {
    const page = browser.contexts()[0]?.pages()[0];
    if (page)
      console.log((await page.locator('body').innerText()).slice(-4000));
  }
  throw error;
} finally {
  await harness.close();
}
