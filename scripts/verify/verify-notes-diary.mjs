import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { createNotesHarness } from '../lib/notes-harness.mjs';

// 日記 at /diary: no diary workspace writes nothing; with one it opens today,
// shows the same date in earlier years, and the year of rings.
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

    // A workspace with 日記 on, and entries in earlier years.
    await api('workspaces/settings', { id: ws, features: ['diary'] });
    for (const [day, text] of [
      [`${year - 1}-${monthDay}`, '去年的今天。'],
      [`${year - 3}-${monthDay}`, '三年前的今天。'],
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

    // 年輪: 那年今日 and today's date shaded by the years written. The tab bar
    // hides while typing, as with the keyboard up, so leave the editor first.
    await page.locator('.diary-date').tap();
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '年輪' })
      .click();
    await page.getByRole('heading', { name: '那年今日' }).waitFor();
    await page.getByText('三年前的今天。').waitFor();
    await page
      .getByRole('button', {
        name: `${now.getMonth() + 1} 月 ${now.getDate()} 日：寫過 2 年`,
      })
      .waitFor();
    // 今天 goes back to today's entry.
    await page
      .getByRole('navigation', { name: '日記' })
      .getByRole('button', { name: '今天' })
      .click();
    await years.waitFor();
    assert.deepEqual(errors, []);
    await api('workspaces/settings', { id: ws, features: [] });
    await browser.close();
    browser = undefined;
    console.log(
      `${name}: diary with no workspace, today on launch, earlier years, filling a missing year, year rings and 那年今日 at 390px passed.`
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
