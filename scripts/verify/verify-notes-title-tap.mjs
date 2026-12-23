import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { devices, webkit } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

/**
 * On touch screens the page's 新增圖示／新增封面／頁面資訊 row (shown on
 * hover with a mouse) is visible and above the title: tapping the title
 * edits it, and never opens the cover picker.
 */
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-title-tap-'))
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
      frontmatter: { title: '', workspaceId: 'personal' },
      markdown: 'Body.\n',
    })
  ).post;
  for (const device of ['iPhone 15', 'iPad Mini']) {
    browser = await webkit.launch();
    const page = await browser.newPage({
      ...devices[device],
      serviceWorkers: 'block',
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(
      `${origin}/app?workspace=personal&path=${encodeURIComponent(note.path)}`
    );
    const title = page.getByRole('textbox', { name: '筆記標題', exact: true });
    await title.waitFor();
    const row = page.locator('.cms-page-affordances');
    const cover = page.getByRole('button', { name: '新增封面' });
    const box = await title.boundingBox();
    const rowBox = await row.boundingBox();
    assert(
      rowBox.y + rowBox.height <= box.y + 1,
      `${device}: row ${JSON.stringify(rowBox)} overlaps the title ${JSON.stringify(box)}`
    );
    assert.equal(
      await row.evaluate((el) => getComputedStyle(el).opacity),
      '1',
      `${device}: the row is visible without hover`
    );
    // Taps across the title's first line edit the title.
    for (const x of [0.1, 0.3, 0.5]) {
      await page.touchscreen.tap(box.x + box.width * x, box.y + 8);
      await delay(250);
      assert.equal(
        await page.getByRole('dialog', { name: '頁面封面' }).count(),
        0,
        `${device}: tapping the title at ${x} opened the cover picker`
      );
      assert(
        await title.evaluate((el) => el === document.activeElement),
        `${device}: tapping the title at ${x} did not focus it`
      );
      await page.evaluate(() => document.activeElement?.blur());
    }
    // The visible row still opens the picker when tapped on purpose.
    await cover.tap();
    await page.getByRole('button', { name: '上傳圖片' }).waitFor();
    assert.deepEqual(errors, []);
    await browser.close();
    browser = null;
    console.log(
      `${device}: page decor row visible above the title, title taps edit it passed.`
    );
  }
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
