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
import sharp from 'sharp';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';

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
  // The diary's day starts at 4 AM (DIARY_DAY_START_HOUR in date-mention.ts).
  const now = new Date(Date.now() - 4 * 3_600_000);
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
      [`${year - 1}-${monthDay}`, '去年的今天。 #旅行'],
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
    // Today reads as a chat: 加照片 then 送出 adds a photo to the end of the day.
    const chat = page.getByRole('form', { name: '寫今天' });
    const chooser = page.waitForEvent('filechooser');
    await chat.getByRole('button', { name: '加照片' }).click();
    await (await chooser).setFiles({
      name: 'today.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="teal"/></svg>'
      ),
    });
    await chat.getByRole('button', { name: '送出' }).click();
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
    // A photo taken on another day goes to that day once confirmed.
    const takenOn = `${year - 2}-01-15`;
    const dated = await sharp({
      create: { width: 8, height: 8, channels: 3, background: '#f80' },
    })
      .jpeg()
      .withExif({ IFD2: { DateTimeOriginal: `${year - 2}:01:15 09:00:00` } })
      .toBuffer();
    page.once('dialog', (dialog) => {
      assert.match(dialog.message(), /1\/15（1 張）/);
      void dialog.accept();
    });
    const datedChooser = page.waitForEvent('filechooser');
    await chat.getByRole('button', { name: '加照片' }).click();
    await (await datedChooser).setFiles({
      name: 'taken.jpg',
      mimeType: 'image/jpeg',
      buffer: dated,
    });
    await chat.getByRole('button', { name: '送出' }).click();
    for (let i = 0; ; i++) {
      const other = await readFile(
        path.join(pages, ws, `${takenOn}.mdx`),
        'utf8'
      ).catch(() => '');
      if (/!\[\]\([^)]*taken[^)]*\.jpg\)/.test(other)) break;
      assert(i < 80, `the photo goes to the day it was taken: ${other}`);
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
    assert(
      !(await readFile(path.join(pages, ws, `${today}.mdx`), 'utf8')).includes(
        'taken'
      ),
      'a photo from another day stays out of today'
    );
    await years
      .getByRole('button', { name: `${year - 1} 年`, exact: true })
      .click();
    await years.getByText('去年的今天。').waitFor();
    // 全部: every earlier year stacked, the skipped one offering 補寫.
    await years.getByRole('button', { name: '全部' }).click();
    await years
      .getByRole('article', { name: `${year - 1} 年的這一天` })
      .getByText('去年的今天。')
      .waitFor();
    await years
      .getByText(`${year - 2} 沒寫`)
      .getByRole('button', { name: '補寫這一年' })
      .waitFor();
    // 年輪尺: one line per year, with what was written and what was left empty.
    await years.getByRole('button', { name: '年輪尺' }).click();
    await years
      .getByRole('region', { name: '年輪尺' })
      .getByText(/寫過 \d+ 年 · 空著 [1-9]\d* 年/)
      .waitFor();
    await years.getByRole('button', { name: '年輪尺' }).click();
    // Two years back was skipped: it can be filled in.
    await years
      .getByRole('button', { name: `${year - 2} 年（沒寫，點一下補寫）` })
      .click();
    await page
      .getByRole('region', { name: '往年的這一天' })
      .getByText(String(year - 3))
      .waitFor();
    await until(
      async () =>
        (await api('pages?markdown=0')).posts.some(
          (p) => p.frontmatter?.daily === `${year - 2}-${monthDay}`
        ),
      Boolean,
      { timeoutMs: 10000, label: 'filling in a missing year opens that day' }
    );

    // 記錄: 那年今日, then the week/month/year review or every day by month. The tab bar
    // hides while typing, as with the keyboard up, so leave the editor first.
    await page.locator('.diary-date').tap();
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '記錄' })
      .click();
    const rings = page.getByRole('region', { name: '限動' });
    await rings.getByRole('button', { name: '3 年前' }).waitFor();
    // Its own home: the bar names the tab, with no "‹ 日記" back to itself.
    assert.match(await page.locator('.cms-topbar > span').innerText(), /記錄/);
    assert(!(await page.locator('.cms-workspace-home-link').isVisible()));
    // The 3 年前 circle plays that day's photo, not its words or MDX text;
    // the words are read in the day (開啟這一天).
    await rings.getByRole('button', { name: '3 年前' }).click();
    const story = page.getByRole('dialog', { name: '限動' });
    await story.getByRole('img', { name: /的照片$/ }).waitFor();
    assert.equal(await story.getByText('三年前的今天。').count(), 0);
    await story.getByRole('button', { name: '開啟這一天' }).waitFor();
    assert.equal(await page.getByText('<NoteImage').count(), 0);
    // Played circles turn grey.
    await story.getByRole('button', { name: '關閉' }).click();
    await story.waitFor({ state: 'hidden' });
    await page.waitForFunction(
      () =>
        [...document.querySelectorAll('.diary-rings button')].find((b) =>
          b.textContent?.includes('3 年前')
        )?.className === 'seen',
      undefined,
      { timeout: 5000 }
    );
    assert.equal(await page.getByText('年輪').count(), 0);
    // 日: a card a day under a week of photos; a tap on a day goes to its card.
    const strip = page.getByRole('region', { name: '這一週' });
    await strip.getByText(/已記 \d+ 篇/).waitFor();
    await page.locator('.diary-card').first().waitFor();
    // 記錄 cards switch between 週, 月 and 年.
    await page.getByRole('radio', { name: '年' }).click();
    await page
      .locator('.diary-week')
      .getByRole('button', { name: new RegExp(`^${year - 3} 年`) })
      .waitFor();
    await page.getByRole('radio', { name: '週' }).click();
    // A week card opens its entries to read (no story); 播放限動 plays it,
    // 開啟這一天 opens the day for reading, and 編輯 makes it editable.
    const lastWeek = page.locator('.diary-week').last();
    await lastWeek.locator('> button').click();
    await lastWeek
      .locator('.diary-week-open')
      .getByText('三年前的今天。')
      .waitFor();
    assert.equal(await page.getByRole('dialog').count(), 0, 'no story on tap');
    await lastWeek.getByRole('button', { name: '播放限動' }).click();
    await page.getByRole('button', { name: '開啟這一天' }).click();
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
    // 編輯 lives in the top bar and turns into 完成, which goes back to reading.
    const done = page
      .locator('.cms-topbar')
      .getByRole('button', { name: '完成' });
    await done.click();
    await page.locator('.diary-reader').getByText('三年前的今天。').waitFor();
    await edit.click();
    await done.waitFor();
    // Typing # offers the diary's tags; picking one writes it.
    await page
      .locator('[data-element-type="paragraph"]')
      .filter({ hasText: '三年前的今天。' })
      .click();
    await page.keyboard.press('End');
    await page.keyboard.type(' #旅', { delay: 40 });
    await page
      .getByRole('listbox', { name: '標籤' })
      .getByRole('option', { name: /#旅行/ })
      .click();
    for (let i = 0; ; i++) {
      const text = await readFile(
        path.join(pages, ws, `${year - 3}-${monthDay}.mdx`),
        'utf8'
      );
      if (text.includes('三年前的今天。 #旅行')) break;
      assert(i < 80, `the picked tag is saved: ${text}`);
      await page.waitForTimeout(100);
    }
    // A tab tapped while the day is still saving waits for the save instead
    // of being dropped (a slow server, or a phone on a weak connection).
    let releaseSave = () => {};
    const held = new Promise((resolve) => {
      releaseSave = resolve;
    });
    await page.route('**/api/workspace/save', async (route) => {
      await held;
      await route.continue();
    });
    const slowSave = page.waitForRequest('**/api/workspace/save');
    await page.keyboard.type(' 好天氣', { delay: 40 });
    await slowSave;
    await page.evaluate(() =>
      /** @type {HTMLElement | null} */ (document.activeElement)?.blur()
    );
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '日曆' })
      .click();
    await page.waitForTimeout(500);
    const saved = page.waitForResponse('**/api/workspace/save');
    releaseSave();
    await saved;
    await page.unroute('**/api/workspace/save');
    // 年回顧: a summary card first, with no day to open.
    await page.getByRole('button', { name: `${year} 年回顧` }).click();
    const recap = page.getByRole('dialog', { name: `${year} 年回顧` });
    await recap.getByText(/寫了 \d+ 天/).waitFor();
    assert(
      !(await recap.getByRole('button', { name: '開啟這一天' }).isVisible()),
      'the recap summary has no day to open'
    );
    await recap.getByRole('button', { name: '關閉' }).click();
    // 日曆: any month; tapping an empty past day opens it, creating the entry.
    const backfill = `${year - 5}-03-14`;
    await page.getByLabel('選擇月份').fill(backfill.slice(0, 7));
    await page
      .getByRole('group', { name: `${year - 5} 年 3 月` })
      .getByRole('button', { name: '3 月 14 日', exact: true })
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
      .getByRole('button', { name: '記錄' })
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
    // AI: without the private model it says how to set it up; 記到今天 is on.
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: 'AI' })
      .click();
    await page.getByText('要先在設定 → AI → 私人 AI 填本機模型').waitFor();
    assert.equal(
      await page.getByRole('checkbox', { name: '記到今天' }).isChecked(),
      true,
      '記到今天 starts on'
    );
    // Pinning: searching one #tag offers 釘選; it plays as a circle on 記錄.
    assert.equal(
      await page
        .getByRole('navigation', { name: '日記' })
        .getByRole('button', { name: '精選' })
        .count(),
      0,
      'no 精選 tab'
    );
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '搜尋' })
      .click();
    await page.getByRole('searchbox', { name: '搜尋日記' }).fill('#旅行');
    await page.getByRole('button', { name: /^釘選 #旅行/ }).click();
    await page.getByRole('button', { name: '取消釘選 #旅行' }).waitFor();
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '記錄' })
      .click();
    await page
      .getByRole('region', { name: '限動' })
      .getByRole('button', { name: '#旅行' })
      .waitFor();
    // 今天 goes back to today's entry.
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '今天' })
      .click();
    await years.waitFor();
    // The chat bar adds a timed line to today without the editor; offline it waits.
    const todayFile = path.join(pages, ws, `${today}.mdx`);
    const waitFor = async (text, label) => {
      for (let i = 0; ; i++) {
        if ((await readFile(todayFile, 'utf8')).includes(text)) return;
        assert(i < 80, label);
        await page.waitForTimeout(250);
      }
    };
    await chat.getByRole('textbox', { name: '訊息' }).fill(`${name} 聊天寫的`);
    await chat.getByRole('button', { name: '送出' }).click();
    await waitFor(`${name} 聊天寫的`, 'a chat message is appended to today');
    await page
      .locator('.diary-reader-chat .diary-timed', {
        hasText: `${name} 聊天寫的`,
      })
      .waitFor();
    await page.context().setOffline(true);
    await chat.getByRole('textbox', { name: '訊息' }).fill(`${name} 離線寫的`);
    await chat.getByRole('button', { name: '送出' }).click();
    await chat.getByText('等待送出').waitFor();
    await page.context().setOffline(false);
    await waitFor(`${name} 離線寫的`, 'an offline message is sent once online');
    // Opening days tidied the 補寫 day left empty: past empty entries go.
    for (let i = 0; i < 20; i++) {
      const pages = (await api('pages?markdown=0')).posts;
      if (!pages.some((p) => p.frontmatter?.daily === backfill)) break;
      assert(i < 19, 'the empty past day is cleaned up');
      await page.waitForTimeout(250);
    }
    // A wide screen opens on the week desk, not on an entry: one row per
    // year, and a past year's square fills the right column.
    const desk = await browser.newPage({
      viewport: { width: 1280, height: 800 },
    });
    desk.on('pageerror', (e) => errors.push(e.message));
    const countBefore = await pageCount();
    await desk.goto(`${origin}/diary?workspace=${ws}`);
    // It opens on 記錄 (the day cards), with today's message bar on the right.
    await desk.getByRole('tab', { name: '記錄', selected: true }).waitFor();
    await desk.locator('.diary-desk .diary-card').first().waitFor();
    await desk
      .getByRole('complementary', { name: '這一週' })
      .getByRole('form', { name: '寫今天' })
      .waitFor();
    await desk.getByRole('tab', { name: '週' }).click();
    assert(!desk.url().includes('path='), 'the desk opens on no entry');
    await desk.getByRole('button', { name: `${year - 1}-${monthDay}` }).click();
    const side = desk.getByRole('complementary', { name: '這一週' });
    await side
      .getByRole('heading', { name: new RegExp(`^${year - 1}`) })
      .waitFor();
    // 歷年: every date shaded by years written; a date goes back to its week.
    await desk.getByRole('tab', { name: '歷年' }).click();
    const grid = desk.getByRole('region', { name: '歷年' });
    const [mm, dd] = monthDay.split('-').map(Number);
    await grid
      .getByRole('button', {
        name: new RegExp(`^${mm} 月 ${dd} 日，寫過 [2-9]`),
      })
      .click();
    await desk.getByRole('tab', { name: '週', selected: true }).waitFor();
    await desk.getByRole('button', { name: `${year - 1}-${monthDay}` }).click();
    await side.getByRole('button', { name: '打開這一天' }).click();
    await desk.waitForURL(/path=/);
    assert.equal(await pageCount(), countBefore, 'the desk writes nothing');
    await desk.close();
    assert.deepEqual(errors, []);
    // The next browser starts from the same workspace: nothing pinned.
    await api('workspaces/settings', {
      id: ws,
      features: [],
      diaryHighlights: null,
    });
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: diary with no workspace, today on launch, 加照片 (photos from other days go to that day), earlier years, the chat bar (online and queued offline), filling a missing year, 日曆 opens a past date, empty past days cleaned up, 回顧 (story circles, 週/月/年 photo cards), # offers tags, written days open as a clean reading view until 編輯, 那年今日 with photos (full screen on tap) and as a story and search by year at 390px, and the desk (記錄 with today's message bar, 週, 歷年) at 1280px passed.`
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
