import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

// A series page in Blog: its chapters in tree order, "next chapter", and a
// chapter's publish panel numbering it from the tree.
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-series-'))
);
let harness, browser;
try {
  const pages = path.join(root, 'pages');
  await mkdir(pages);
  const note = (id, extra) =>
    writeFile(
      path.join(pages, `${id}.mdx`),
      `---\nid: ${id}\nworkspaceId: blog\n${extra}\n---\n${id} 內容。\n`
    );
  await note('zybo', 'title: Zybo 開發記錄\nseriesSlug: zybo-board');
  await note('ch-b', 'title: 第二篇\nparentId: zybo\norder: 2');
  await note('ch-a', 'title: 第一篇\nparentId: zybo\norder: 1');
  await note('plain', 'title: 一般文章');
  harness = await createNotesHarness({ root });
  const { origin } = harness;
  const api = async (route) => {
    const response = await fetch(`${origin}/api/workspace/${route}`);
    assert(response.ok, route);
    return response.json();
  };
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    browser = withoutServiceWorker(await engine.launch());
    const page = await browser.newPage({
      viewport: { width: 1200, height: 900 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${origin}/app?workspace=blog&path=zybo.mdx`);
    const series = page.getByRole('region', { name: '系列章節' });
    await series.waitFor();
    assert.deepEqual(
      await series.locator('.cms-series-title').allTextContents(),
      ['第一篇', '第二篇'],
      'chapters in tree order'
    );
    assert.equal(
      await series.locator('.cms-series-state').first().textContent(),
      '未發布'
    );

    // Next chapter: a child page at the end, opened right away.
    await series.getByLabel('下一篇標題').fill('第三篇');
    await series.getByRole('button', { name: '新增下一篇' }).click();
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === '第三篇'
    );
    const posts = (await api('pages?markdown=0')).posts;
    const third = posts.find((post) => post.title === '第三篇');
    assert.equal(third.parentId, 'zybo', 'new chapter under the series');
    const status = await api(
      `publication?path=${encodeURIComponent(third.path)}`
    );
    assert.equal(status.series.seriesOrder, 3, 'numbered from the tree');

    // Its publish settings show the place instead of series fields.
    await page.goto(`${origin}/app?workspace=blog&path=ch-b.mdx`);
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === '第二篇'
    );
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    const panel = page.locator('.cms-publication-panel');
    if ((await panel.getAttribute('open')) === null)
      await panel.locator(':scope > summary').click();
    const settings = panel.locator('.cms-publication-settings');
    if ((await settings.getAttribute('open')) === null)
      await settings.locator(':scope > summary').click();
    await settings
      .getByText('系列「Zybo 開發記錄」第 2 篇', { exact: false })
      .waitFor();
    assert.equal(
      await page.getByLabel('Blog series', { exact: true }).count(),
      0
    );

    // A chapter is not offered to become a series itself.
    assert.equal(
      await page.getByRole('checkbox', { name: /這一頁是系列/ }).count(),
      0
    );
    await page.keyboard.press('Escape');

    // A plain page has no chapter list, and its settings offer the switch.
    await page.goto(`${origin}/app?workspace=blog&path=plain.mdx`);
    await page.waitForFunction(
      () =>
        document.querySelector('[aria-label="筆記標題"]')?.value === '一般文章'
    );
    assert.equal(await series.count(), 0);
    await page.getByRole('button', { name: '頁面設定', exact: true }).click();
    await page.getByRole('checkbox', { name: /這一頁是系列/ }).waitFor();

    // The sidebar keeps chapter order even when sorted by date.
    assert.deepEqual(
      await page
        .locator('.cms-tree-page')
        .allTextContents()
        .then((items) =>
          items.filter((t) => /第.篇/.test(t)).map((t) => t.match(/第.篇/)[0])
        ),
      ['第一篇', '第二篇', '第三篇']
    );

    // iPhone: the pages list is one inset group; a left swipe on a row offers
    // 更多, which opens the row's page menu (no ⋯ button there).
    const phone = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: engine.name() !== 'firefox',
    });
    await phone.goto(`${origin}/app?workspace=blog`);
    await phone.getByRole('button', { name: '頁面', exact: true }).click();
    const row = phone.locator('.cms-tree-row', { hasText: '一般文章' });
    await row.waitFor();
    assert.equal(await row.locator('.cms-tree-actions').isVisible(), false);
    await row.evaluate((element) => {
      const touch = (x) => [
        new Touch({ identifier: 1, target: element, clientX: x, clientY: 20 }),
      ];
      element.dispatchEvent(
        new TouchEvent('touchstart', { bubbles: true, touches: touch(300) })
      );
      element.dispatchEvent(
        new TouchEvent('touchend', {
          bubbles: true,
          changedTouches: touch(150),
        })
      );
    });
    await row.getByRole('button', { name: '更多' }).click();
    await phone.getByRole('menuitem', { name: '新增子頁面' }).waitFor();
    await phone.close();
    assert.deepEqual(errors, []);
    await browser.close();
    browser = undefined;
    console.log(`series: ${engine.name()} passed`);
  }
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
