import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * Quotes look the same in the editor as in the preview (and the published
 * blog): the bar on the left, its width and color, the padding, the muted
 * text color and italics, in light and dark. Temporary workspace.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-quote-'))
);
let harness, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  await writeFile(
    path.join(pages, '.layout.json'),
    JSON.stringify({ version: 1, layout: 'workspace-title' })
  );
  harness = await createNotesHarness({ root });
  const { origin } = harness;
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

  const note = (
    await api('page', {
      frontmatter: { title: 'Quote', workspaceId: 'blog' },
      markdown:
        '前一段文字。\n\n> 引用的一句話。\n\n> 第一行引用\n> 第二行引用，**粗體**與[連結](https://example.com)。\n\n後一段文字。\n',
    })
  ).post;
  browser = await chromium.launch();
  const look = (q) => {
    const st = getComputedStyle(q);
    return {
      bar: `${st.borderLeftWidth} ${st.borderLeftStyle} ${st.borderLeftColor}`,
      padding: st.paddingLeft,
      color: st.color,
      italic: st.fontStyle,
    };
  };
  for (const scheme of ['light', 'dark']) {
    const page = await browser.newPage({
      viewport: { width: 1100, height: 700 },
      colorScheme: scheme,
    });
    await page.goto(
      origin + '/app?workspace=blog&path=' + encodeURIComponent(note.path)
    );
    await page
      .locator('[data-slate-string]')
      .filter({ hasText: '前一段文字。' })
      .first()
      .waitFor();
    const editor = await page
      .locator('.yoopta-editor blockquote')
      .evaluateAll(
        (qs, fn) => qs.map(new Function(`return ${fn}`)()),
        look.toString()
      );
    const preview = await browser.newPage({
      viewport: { width: 1100, height: 700 },
      colorScheme: scheme,
    });
    await preview.goto(
      origin +
        (await api(`page?path=${encodeURIComponent(note.path)}`)).post
          .previewUrl
    );
    await preview.getByText('前一段文字。').waitFor();
    const published = await preview
      .locator('.prose blockquote')
      .evaluateAll(
        (qs, fn) => qs.map(new Function(`return ${fn}`)()),
        look.toString()
      );
    assert.equal(editor.length, 2);
    assert.equal(published.length, 2);
    for (const quote of editor)
      assert.deepEqual(
        quote,
        published[0],
        `${scheme}: editor quote looks like the preview`
      );
    assert.match(editor[0].bar, /^4px solid/);
    // Two quotes stay apart, each with its own bar.
    const boxes = await page
      .locator('.yoopta-editor blockquote')
      .evaluateAll((qs) => qs.map((q) => q.getBoundingClientRect().toJSON()));
    assert(boxes[1].top - boxes[0].bottom >= 12, `${scheme}: quotes apart`);
    await page.close();
    await preview.close();
  }
  console.log(
    'Quotes: the editor shows them like the preview (bar, padding, muted italic text) in light and dark.'
  );
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
