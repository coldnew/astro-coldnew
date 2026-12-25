import assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

// 日記 at /diary: no diary workspace writes nothing; with one it opens today,
// shows the same date in earlier years, and every day by month.
const root = await realpath(
  await mkdtemp(path.join(os.tmpdir(), 'notes-diary-'))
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
  const pageCount = async () =>
    (await api('pages?markdown=0')).posts.filter((post) => !post.deletedAt)
      .length;
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  const monthDay = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const year = now.getFullYear();
  const today = `${year}-${monthDay}`;
  const BROWSERS = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const engine of [chromium, firefox].filter((e) =>
    BROWSERS.includes(e.name())
  )) {
    const name = engine.name();
    // Blog publishes, so it cannot be a diary; each browser reuses 個人筆記.
    const ws = 'personal';
    browser = withoutServiceWorker(await engine.launch());
    // A phone: the tab bar is for touch screens.
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      ...(name === 'chromium' ? { isMobile: true } : {}),
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));

    // No diary workspace yet: an offer to create one, and nothing written.
    const before = await pageCount();
    await page.goto(`${origin}/diary`);
    await page
      .getByRole('region', { name: '日記' })
      .getByRole('button', { name: '建立日記' })
      .waitFor();
    assert.equal(await pageCount(), before, 'no diary workspace: no page');
    assert.equal(await page.title(), '日記');
    // Nothing of 個人筆記 in the top bar while there is no diary.
    assert(!(await page.locator('.cms-mobile-workspace-picker').isVisible()));
    assert(!(await page.locator('.cms-workspace-home-link').isVisible()));

    // A workspace with 日記 on, and entries in earlier years.
    await api('workspaces/settings', { id: ws, features: ['diary'] });
    for (const [day, text] of [
      [`${year - 1}-${monthDay}`, '去年的今天。'],
      [
        `${year - 3}-${monthDay}`,
        '三年前的今天。\n\n<NoteImage src="sea.png" alt="海" />',
      ],
    ])
      if (
        !(await api('pages?markdown=0')).posts.some(
          (p) => p.frontmatter?.daily === day
        )
      )
        await api('page', {
          frontmatter: { title: day, workspaceId: ws, daily: day },
          markdown: `${text}\n`,
        });

    // Opens on today's entry, with earlier years above it.
    await page.goto(`${origin}/diary`);
    const years = page.getByRole('region', { name: '往年的這一天' });
    await years.waitFor();
    assert.equal(
      page.url(),
      `${origin}/diary?workspace=${ws}&path=${encodeURIComponent((await api('pages?markdown=0')).posts.find((p) => p.frontmatter?.daily === today && p.workspaceId === ws).path)}`
    );
    // 加照片 adds a photo under what today's entry says.
    const chooser = page.waitForEvent('filechooser');
    await years.getByRole('button', { name: '加照片' }).click();
    await (await chooser).setFiles({
      name: 'today.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>'
      ),
    });
    for (let i = 0; ; i++) {
      const entry = {
        markdown: await readFile(path.join(pages, ws, `${today}.mdx`), 'utf8'),
      };
      if (entry.markdown.includes('today.svg')) break;
      assert(
        i < 80,
        `the photo is saved in today’s entry: ${JSON.stringify(entry?.markdown)}`
      );
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    await years
      .getByRole('button', { name: `${year - 1} 年`, exact: true })
      .click();
    await years.getByText('去年的今天。').waitFor();
    // Two years back was skipped: it can be filled in.
    await years
      .getByRole('button', { name: `${year - 2} 年（沒寫，點一下補寫）` })
      .click();
    await page
      .getByRole('region', { name: '往年的這一天' })
      .getByText(String(year - 3))
      .waitFor();
    assert(
      (await api('pages?markdown=0')).posts.some(
        (p) => p.frontmatter?.daily === `${year - 2}-${monthDay}`
      ),
      'filling in a missing year opens that day'
    );

    // 回顧: 那年今日, then the week/month/year review or every day by month. The tab bar
    // hides while typing, as with the keyboard up, so leave the editor first.
    await page.locator('.diary-date').tap();
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '回顧' })
      .click();
    await page.getByRole('heading', { name: '那年今日' }).waitFor();
    // Its own home: the bar names the tab, with no "‹ 日記" back to itself.
    assert.match(await page.locator('.cms-topbar > span').innerText(), /回顧/);
    assert(!(await page.locator('.cms-workspace-home-link').isVisible()));
    await page.getByText('三年前的今天。').waitFor();
    // Its photo shows in a strip, not as MDX text.
    // Tapping it opens the photo full screen; ✕ closes.
    await page
      .getByRole('button', { name: `放大${year - 3} 年的照片 1` })
      .click();
    const viewer = page.getByRole('dialog', { name: `${year - 3} 年的照片` });
    await viewer
      .getByRole('img', { name: `${year - 3} 年的照片 1／1` })
      .waitFor();
    await viewer.getByRole('button', { name: '關閉照片' }).click();
    await viewer.waitFor({ state: 'hidden' });
    assert.equal(await page.getByText('<NoteImage').count(), 0);
    // 播放 plays 那年今日 as a story: the words, then the photo; tapping the
    // right side moves on, and ✕ closes.
    await page
      .getByRole('region', { name: '那年今日' })
      .getByRole('button', { name: '播放' })
      .click();
    const story = page.getByRole('dialog', { name: '那年今日' });
    await story.getByText('三年前的今天。').waitFor();
    await story
      .locator('.diary-story-stage')
      .click({ position: { x: 300, y: 300 } });
    await story.getByRole('img', { name: /的照片$/ }).waitFor();
    await story.getByRole('button', { name: '關閉' }).click();
    await story.waitFor({ state: 'hidden' });
    // 回顧 starts on 週; 全部 lists the written years' days by month.
    const scope = page.getByRole('group', { name: '回顧範圍' });
    assert.equal(
      await scope
        .getByRole('button', { name: '週' })
        .getAttribute('aria-pressed'),
      'true'
    );
    await scope.getByRole('button', { name: '全部' }).click();
    await page
      .locator('.diary-home')
      .getByRole('list', { name: `${year - 3} 年 ${now.getMonth() + 1} 月` })
      .waitFor();
    assert.equal(await page.getByText('年輪').count(), 0);
    // A written day opens for reading; 編輯 makes it editable.
    await page
      .locator('.diary-home')
      .getByRole('list', { name: `${year - 3} 年 ${now.getMonth() + 1} 月` })
      .getByRole('button')
      .first()
      .click();
    const edit = page.getByRole('button', { name: '編輯', exact: true });
    await edit.waitFor();
    // Read as a clean entry: the editor and its tools are out of sight.
    await page.locator('.diary-reader').getByText('三年前的今天。').waitFor();
    assert(!(await page.locator('.cms-document-fieldset').isVisible()));
    assert(!(await page.locator('.cms-page-affordances').isVisible()));
    assert.equal(
      await page.locator('.yoopta-editor [contenteditable="true"]').count(),
      0
    );
    await edit.click();
    await page
      .locator('.yoopta-editor [contenteditable="true"]')
      .first()
      .waitFor();
    assert.equal(await page.locator('.diary-reader').count(), 0);
    await page.evaluate(() =>
      /** @type {HTMLElement | null} */ (document.activeElement)?.blur()
    );
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '回顧' })
      .click();
    // 補寫: picking any past date opens that day, creating the entry.
    const backfill = `${year - 5}-03-14`;
    await page
      .locator('.diary-home')
      .getByLabel('補寫哪一天的日記')
      .fill(backfill);
    await page
      .locator('.diary-home')
      .getByRole('button', { name: '寫這天' })
      .click();
    await page.waitForURL((url) =>
      url.href.includes(encodeURIComponent(backfill))
    );
    assert(
      (await api('pages?markdown=0')).posts.some(
        (p) => p.frontmatter?.daily === backfill
      ),
      '補寫 creates the picked day'
    );
    await page.locator('.diary-date').tap();
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '回顧' })
      .click();
    // 搜尋: every year's entries with the words, grouped by year.
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '搜尋' })
      .click();
    await page.getByRole('searchbox', { name: '搜尋日記' }).fill('的今天');
    await page.getByRole('heading', { name: `${year - 1} 年 1 天` }).waitFor();
    await page.getByRole('heading', { name: `${year - 3} 年 1 天` }).waitFor();
    await page
      .getByRole('region', { name: `${year - 3} 年 1 天` })
      .getByRole('button')
      .click();
    // The result opens that year's entry.
    await page.waitForURL((url) =>
      url.href.includes(encodeURIComponent(`${year - 3}-${monthDay}`))
    );
    await page.locator('.diary-reader').getByText('三年前的今天。').waitFor();
    await page.locator('.diary-date').tap();
    // 今天 goes back to today's entry.
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '今天' })
      .click();
    await years.waitFor();
    // Opening days tidied the 補寫 day left empty: past empty entries go.
    for (let i = 0; i < 20; i++) {
      const pages = (await api('pages?markdown=0')).posts;
      if (!pages.some((p) => p.frontmatter?.daily === backfill)) break;
      assert(i < 19, 'the empty past day is cleaned up');
      await page.waitForTimeout(250);
    }
    assert.deepEqual(errors, []);
    await api('workspaces/settings', { id: ws, features: [] });
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: diary with no workspace, today on launch, 加照片, earlier years, filling a missing year, 補寫 a past date, empty past days cleaned up, 回顧 (週 by default, 全部 by month), written days open as a clean reading view until 編輯, 那年今日 with photos (full screen on tap) and as a story and search by year at 390px passed.`
    );
  }
} catch (error) {
  const page = browser?.contexts()[0]?.pages()[0];
  if (page) {
    await mkdir('agent-screenshots', { recursive: true });
    await page.screenshot({
      path: 'agent-screenshots/diary-failure.png',
      fullPage: true,
    });
  }
  throw error;
} finally {
  await browser?.close();
  await harness?.close();
  await rm(root, { recursive: true, force: true });
}
