import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { devices, webkit } from 'playwright';
import { createNotesHarness, waitSaved } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-mobile-topbar-' });
try {
  const post = (
    await fixture.api('page', {
      frontmatter: {
        title: '手機長標題測試：筆記工具與儲存狀態不應互相遮擋'.repeat(3),
        workspaceId: 'blog',
      },
      markdown: 'Keep this paragraph unchanged.\n',
    })
  ).post;
  const browser = await fixture.launch(webkit);
  const context = await browser.newContext(devices['iPhone 13']);
  const page = await context.newPage();
  const url = `${fixture.origin}/app?workspace=blog&path=${encodeURIComponent(post.path)}`;
  await page.goto(url);
  await page.locator('[data-slate-string]').first().waitFor();
  await waitSaved(page);
  const peer = await context.newPage();
  await peer.goto(url);
  await peer.locator('[data-slate-string]').first().waitFor();
  await page.bringToFront();
  // Someone only viewing is noise on a phone: it stays out of the bar.
  const viewing = page
    .locator('.cms-page-presence')
    .filter({ hasText: '其他視窗' });
  await viewing.waitFor({ state: 'attached' });
  assert.equal(await viewing.isVisible(), false, 'viewers hidden on phones');
  for (const width of [320, 390, 640]) {
    await page.setViewportSize({ width, height: 844 });
    const trigger = page.getByLabel('筆記工具', { exact: true });
    await trigger.waitFor();
    // The iOS look keeps ✦ AI in the top bar on phones, as a 32px pill.
    const ai = page.getByLabel('✦ AI', { exact: true });
    assert.equal(await ai.isVisible(), true, `${width}px: ✦ AI visible`);
    const aiBox = await ai.boundingBox();
    assert(aiBox.height >= 32 && aiBox.x + aiBox.width <= width + 1);
    await trigger.tap();
    const panel = page.locator('.cms-compact-note-panel');
    await panel.waitFor();
    const bounds = await panel.boundingBox();
    assert(bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
    for (const button of await panel
      .locator('button:visible,a:visible')
      .all()) {
      const box = await button.boundingBox();
      assert(
        box.width >= 43.5 && box.height >= 43.5,
        `${width}px ${await button.textContent()} ${JSON.stringify(box)}`
      );
    }
    await page.keyboard.press('Escape');
    assert.equal(await panel.isVisible(), false);
    assert.equal(
      await trigger.evaluate((element) => element === document.activeElement),
      true
    );
    await trigger.tap();
    // A tap outside the sheet (here on the title, under the dimmed page) closes it.
    const title = await page
      .getByLabel('筆記標題', { exact: true })
      .boundingBox();
    await page.touchscreen.tap(title.x + 20, title.y + title.height / 2);
    await panel.waitFor({ state: 'hidden' });
    await trigger.tap();
    await panel.getByRole('button', { name: '版本紀錄', exact: true }).tap();
    await page
      .getByRole('button', { name: '關閉版本紀錄', exact: true })
      .waitFor();
    assert.equal(await panel.isVisible(), false);
    await page.getByRole('button', { name: '關閉版本紀錄', exact: true }).tap();
    const layout = await page.locator('.cms-topbar').evaluate((bar) => {
      const box = (selector) => {
        const r = bar.querySelector(selector).getBoundingClientRect();
        return {
          x: r.x,
          right: r.right,
          y: r.y,
          bottom: r.bottom,
          height: r.height,
        };
      };
      return {
        status: box('.cms-save-status'),
        presence: box('.cms-page-presence'),
        tools: box('.cms-compact-note-actions > summary'),
        actions: box('.cms-page-actions'),
        overflow: document.documentElement.scrollWidth > innerWidth + 1,
      };
    });
    assert.equal(layout.overflow, false);
    // One navigation row: page actions live in the "…" menu, "saved" and mere viewers are not shown (another window editing still is).
    const parts = ['presence', 'tools'];
    for (const [i, a] of parts.entries())
      for (const b of parts.slice(i + 1)) {
        const [p, q] = [layout[a], layout[b]];
        const apart =
          p.right <= q.x + 1 ||
          q.right <= p.x + 1 ||
          p.bottom <= q.y + 1 ||
          q.bottom <= p.y + 1;
        assert(apart, `${width}px: ${a} overlaps ${b}`);
      }
    assert.equal(layout.status.height, 0, `${width}px: saved status hidden`);
    assert.equal(layout.actions.height, 0, `${width}px: page actions folded`);
    assert.equal(layout.presence.height, 0, `${width}px: viewers hidden`);
    if (width === 390) {
      await mkdir('agent-screenshots', { recursive: true });
      await page.screenshot({ path: 'agent-screenshots/mobile-topbar.png' });
    }
    console.log(
      `${width}px: long title, separate save/presence status, touch tools, outside/Escape/action dismissal passed`
    );
  }
  await page.setViewportSize({ width: 320, height: 240 });
  await page.getByLabel('筆記工具', { exact: true }).tap();
  const shortPanel = page.locator('.cms-compact-note-panel');
  await shortPanel.waitFor();
  // Measure where the sheet settles, not mid slide-in.
  await shortPanel.evaluate((element) =>
    Promise.all(element.getAnimations().map((animation) => animation.finished))
  );
  const shortBounds = await shortPanel.boundingBox();
  assert(shortBounds.y >= 0 && shortBounds.y + shortBounds.height <= 240);
  await page.keyboard.press('Escape');
  // Phone home: the note list with the tab bar; a note goes back to it with "‹ workspace".
  await page.setViewportSize({ width: 390, height: 844 });
  const backLink = page.getByRole('button', {
    name: '工作區首頁',
    exact: true,
  });
  assert.equal(await backLink.isVisible(), true, 'back link on a note');
  await backLink.tap();
  // The blog's home is a dashboard: a draft shows under 繼續寫.
  const row = page
    .getByRole('region', { name: '繼續寫' })
    .locator('.cms-home-card')
    .filter({ hasText: '手機長標題測試' })
    .first();
  await row.waitFor();
  // The tab bar's 頁面／搜尋／新筆記／首頁 stay at thumb reach.
  for (const name of ['頁面', '搜尋', '新筆記', '首頁', '待辦'])
    assert.equal(
      await page
        .getByRole('navigation', { name: '快速操作' })
        .getByRole('button', { name, exact: true })
        .isVisible(),
      true,
      `${name} on the tab bar`
    );
  await row.tap();
  await page.getByLabel('筆記標題', { exact: true }).waitFor();
  console.log('phone home: 繼續寫 card, back link, tab bar passed');
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByLabel('✦ AI', { exact: true }).waitFor();
  // Desktop keeps four main actions in the bar; the rest stay in one ⋯ menu.
  assert.equal(await page.getByLabel('筆記工具', { exact: true }).count(), 1);
  assert.equal(
    (await fixture.api(`page?id=${post.id}`)).post.markdown,
    post.markdown
  );
  await browser.close();
} finally {
  await fixture.close();
}
