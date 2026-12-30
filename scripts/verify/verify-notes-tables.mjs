import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, firefox, webkit } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

// A GFM table typed in Markdown edits as a table: change one cell, reload,
// and the file holds the change with every other cell as it was.
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-tables-'))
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
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox, webkit].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    const workspace = (await api('workspaces', { name: `Tables ${name}` }))
      .workspace.id;
    const table =
      '| 函式 | 用途 |\n| :--- | ---: |\n| **open** | 打開檔案 |\n| `read` | 讀取 |\n';
    const note = (
      await api('page', {
        frontmatter: { title: 'Table note', workspaceId: workspace },
        markdown: `Before the table.\n\n${table}\nAfter the table.\n`,
      })
    ).post;
    const read = async () =>
      (await api('pages')).posts.find((post) => post.id === note.id).markdown;
    const until = async (predicate) => {
      for (let i = 0; ; i++) {
        const markdown = await read();
        if (predicate(markdown)) return markdown;
        if (i > 80) throw Error(`Save not observed:\n${markdown}`);
        await delay(100);
      }
    };
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1280, height: 900 },
    });
    const errors = [];
    page.on('pageerror', appErrors(errors, origin));
    const open = async () => {
      await page.goto(
        `${origin}/app?workspace=${workspace}&path=${encodeURIComponent(note.path)}`
      );
      await page.waitForFunction(
        () =>
          document.querySelector('[aria-label="筆記標題"]')?.value ===
          'Table note'
      );
    };
    await open();
    // A table, not the raw-source block.
    const cell = (text) =>
      page.locator('.cms-editor td, .cms-editor th').filter({ hasText: text });
    await cell('打開檔案').waitFor();
    assert.equal(await page.locator('.cms-editor table').count(), 1);
    assert.equal(
      await read(),
      `Before the table.\n\n${table}\nAfter the table.\n`
    );

    // Replace one cell's text.
    const leaf = cell('讀取').locator('[data-slate-string]').last();
    const box = await leaf.boundingBox();
    await page.mouse.click(box.x + box.width - 1, box.y + box.height / 2);
    await delay(200);
    for (let i = 0; i < 2; i++) await page.keyboard.press('Backspace');
    await page.keyboard.type('寫入', { delay: 40 });
    const saved = await until((md) => md.includes('寫入'));
    // Only that cell's text changed; alignment and formatting stayed.
    const cells = (md) =>
      md
        .split('\n')
        .filter((line) => line.startsWith('|'))
        .map((line) =>
          line
            .slice(1, -1)
            .split('|')
            // The separator keeps its alignment; dash counts are padding.
            .map((part) => part.trim().replace(/-+/, '-'))
        );
    assert.deepEqual(cells(saved), [
      ['函式', '用途'],
      [':-', '-:'],
      ['**open**', '打開檔案'],
      ['`read`', '寫入'],
    ]);
    assert(saved.startsWith('Before the table.\n\n'), saved);
    assert(saved.trimEnd().endsWith('After the table.'), saved);

    // After a reload it is still a table with the edit.
    await open();
    await cell('寫入').waitFor();
    assert.equal(await page.locator('.cms-editor table').count(), 1);
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: a Markdown table edits as a table, one cell changes, and it reloads as a table passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/tables-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
