import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createNotesHarness, until } from '../lib/notes-harness.mjs';

// 日記: a day started offline still reaches the server after the app reloads
// in the same window (signing in again after a server restart does that).
const fixture = await createNotesHarness({ prefix: 'notes-diary-offline-' });
try {
  const ws = 'personal';
  await fixture.api('workspaces/settings', { id: ws, features: ['diary'] });
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  // The 8th of this month, or of last month when today is the 8th or earlier.
  const month =
    now.getDate() > 8
      ? now
      : new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const day = `${month.getFullYear()}-${pad(month.getMonth() + 1)}-08`;
  const pages = async () =>
    (await fixture.api('pages')).posts.filter((post) => !post.deletedAt);
  assert(!(await pages()).some((post) => post.frontmatter?.daily === day));

  const proxy = await fixture.networkProxy();
  const browser = await fixture.launch(chromium);
  const page = await (
    await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    })
  ).newPage();
  page.setDefaultTimeout(20000);
  page.on('dialog', (dialog) => void dialog.accept());
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const url = `${proxy.origin}/diary?workspace=${ws}`;
  await page.goto(url);
  await page.reload();
  await page.waitForTimeout(6000); // the offline copy is mirrored

  proxy.setOnline(false);
  await page.goto(url);
  await page.locator('.cms-workspace-home-link').first().click();
  const tabs = page.getByRole('navigation', { name: '日記', exact: true });
  await tabs.getByRole('button', { name: '日曆' }).click();
  if (month !== now) await page.getByRole('button', { name: '上個月' }).click();
  await page
    .getByRole('button', {
      name: `${month.getMonth() + 1} 月 8 日`,
      exact: true,
    })
    .click();
  await page.getByText('已暫存在此裝置').first().waitFor();
  await page
    .locator('.cms-editor-panel [contenteditable="true"]')
    .first()
    .click();
  await page.keyboard.type('offline-day-after-reload');
  await page.waitForTimeout(3000);
  // The day has no path until it is sent; 日曆 still leaves it.
  await page.evaluate(() => document.activeElement?.blur()); // the tab bar hides while typing
  await tabs.getByRole('button', { name: '日曆' }).click();
  await page
    .getByRole('button', {
      name: `${month.getMonth() + 1} 月 8 日`,
      exact: true,
    })
    .waitFor();
  // AI is only unavailable offline, in words, not the browser's "Failed to fetch".
  await tabs.getByRole('button', { name: 'AI' }).click();
  const chat = page.getByRole('form', { name: '問日記' });
  await chat.getByRole('checkbox', { name: '記到今天' }).uncheck();
  await chat.getByRole('textbox', { name: '問題' }).fill('這週我做了什麼');
  await page.keyboard.press('Enter');
  await page.getByText('暫時無法使用：連不到伺服器').first().waitFor();
  assert.equal(
    await page.getByText(/Failed to fetch|Load failed|NetworkError/).count(),
    0
  );

  proxy.setOnline(true);
  await page.reload();
  const synced = await until(
    async () =>
      (await pages()).filter(
        (post) =>
          post.frontmatter?.daily === day &&
          post.markdown.includes('offline-day-after-reload')
      ),
    (found) => found.length > 0,
    { timeoutMs: 40000, label: 'The offline day on the server' }
  );
  await page.waitForTimeout(12000); // a later round must not create it again
  assert.equal(
    (await pages()).filter((post) => post.frontmatter?.daily === day).length,
    1,
    'one page for the day'
  );
  assert.equal(synced[0].frontmatter.date, day);
  assert.deepEqual(errors, []);
  await browser.close();
  await proxy.close();
  console.log(
    'chromium: a diary day started offline syncs once after the app reloads in the same window'
  );
} finally {
  await fixture.close();
}
