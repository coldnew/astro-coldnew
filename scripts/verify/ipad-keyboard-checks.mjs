import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { settleFocus, untilSteady } from '../lib/steady.mjs';

/** Hardware-key events delivered to WebKit; iPadOS interception needs a device. */
export async function checkIpadKeyboard({ page, api, origin, device }) {
  const note = (
    await api('page', {
      frontmatter: {
        title: `iPad keyboard ${device}`,
        workspaceId: 'blog',
        customKeyboard: 'keep',
      },
      markdown: 'Keyboard alpha.\n\nKeyboard bravo.\n\nKeyboard charlie.\n',
    })
  ).post;
  // Allow the previous fixture's reads/save to settle before a full navigation;
  // mobile WebKit otherwise reports aborted fetches as access-control errors.
  await delay(1000);
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const block = (value) =>
    page
      .locator('.yoopta-editor [data-yoopta-block-id]')
      .filter({ hasText: value })
      .first();
  await block('Keyboard alpha.').waitFor();
  const caret = async (value) => {
    // Collapse the old selection before pointing at a paragraph that the
    // touch toolbar (now below the selection) can temporarily cover.
    await page.keyboard.press('ArrowRight');
    await delay(100);
    await block(value).locator('[data-slate-string]').last().click();
    // Let Slate adopt the clicked caret before keys (see ipad-selection-checks).
    await delay(200);
    await page.keyboard.press('Meta+ArrowRight');
    await delay(100);
  };
  const selectAlpha = async () => {
    await caret('Keyboard alpha.');
    await page.keyboard.press('Meta+ArrowLeft');
    await delay(100);
    await settleFocus(page);
    for (let i = 0; i < 'Keyboard'.length; i++) {
      await page.keyboard.press('Shift+ArrowRight');
      await delay(30);
    }
    assert.equal(
      await page.evaluate(() => getSelection().toString()),
      'Keyboard'
    );
  };
  await caret('Keyboard alpha.');
  await page.keyboard.press('Meta+k');
  const quick = page.getByRole('dialog', { name: '快速搜尋', exact: true });
  await quick.waitFor();
  await page.keyboard.press('Escape');
  await quick.waitFor({ state: 'detached' });

  await selectAlpha();
  await page.keyboard.press('Meta+b');
  await block('Keyboard alpha.').locator('strong').waitFor();
  // Let the preceding edit's normal auto-save finish before observing strike.
  await delay(1100);
  let saves = 0;
  const countSave = (request) => {
    if (
      request.method() === 'POST' &&
      request.url().endsWith('/api/workspace/save')
    )
      saves++;
  };
  page.on('request', countSave);
  await page.keyboard.press('Meta+Shift+s');
  await block('Keyboard alpha.').locator('s').waitFor();
  // Auto-save waits 900ms; this catches an unintended immediate Cmd S handler.
  await delay(150);
  page.off('request', countSave);
  assert.equal(
    saves,
    0,
    'Cmd Shift S applies strike without invoking immediate save'
  );
  await page.keyboard.press('Meta+k');
  const link = page.getByRole('textbox', { name: '連結網址或頁面' });
  await link.waitFor();
  assert.equal(
    await quick.count(),
    0,
    'selected text keeps the link meaning of Cmd K'
  );
  await link.fill('https://example.com/ipad');
  await page.keyboard.press('Enter');
  await block('Keyboard alpha.')
    .locator('a[href="https://example.com/ipad"]')
    .waitFor();
  // Link editing restores the selection on a frame and an 80ms fallback.
  await delay(150);

  await caret('Keyboard bravo.');
  await page.keyboard.press('Meta+/');
  const menu = page.getByRole('menu', { name: '區塊操作' });
  await menu.getByRole('group', { name: '轉換成' }).waitFor();
  await menu
    .getByRole('menuitemradio', { name: '標題 2', exact: true })
    .click();
  await block('Keyboard bravo.').locator('h2').waitFor();
  await caret('Keyboard charlie.');
  await page.keyboard.press('Meta+d');
  await page.waitForFunction(
    () =>
      [
        ...document.querySelectorAll('.yoopta-editor [data-slate-string]'),
      ].filter((el) => el.textContent === 'Keyboard charlie.').length === 2
  );
  await delay(100);
  await page
    .locator('.yoopta-editor [data-slate-string]')
    .filter({ hasText: 'Keyboard charlie.' })
    .last()
    .click();
  await page.keyboard.press('Meta+ArrowRight');
  await page.keyboard.type(' copy');
  await block('Keyboard charlie. copy').waitFor();
  const texts = async () =>
    (
      await page.locator('.yoopta-editor [data-slate-editor]').allTextContents()
    ).map((value) => value.replaceAll('\uFEFF', ''));
  await page.keyboard.press('Meta+Shift+ArrowUp');
  assert.deepEqual(await texts(), [
    'Keyboard alpha.',
    'Keyboard bravo.',
    'Keyboard charlie. copy',
    'Keyboard charlie.',
  ]);
  await page.keyboard.press('Meta+Shift+ArrowDown');
  assert.deepEqual(await texts(), [
    'Keyboard alpha.',
    'Keyboard bravo.',
    'Keyboard charlie.',
    'Keyboard charlie. copy',
  ]);

  // Let the block move put the caret back first, or it takes focus from
  // the find box.
  await settleFocus(page);
  await page.keyboard.press('Meta+f');
  const find = page.getByRole('search', { name: '在此頁尋找' });
  await find.waitFor();
  // ⌘F leaves the find box focused, so typing goes there.
  await untilSteady(
    page,
    () => document.activeElement?.getAttribute('aria-label') === '尋找'
  );
  await find.getByRole('textbox', { name: '尋找', exact: true }).fill('bravo');
  await page.keyboard.press('Escape');
  await find.waitFor({ state: 'detached' });
  await caret('Keyboard charlie. copy');
  await page.keyboard.type(' saved');
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === 'POST' &&
      response.url().endsWith('/api/workspace/save')
  );
  await page.keyboard.press('Meta+s');
  assert((await saved).ok());
  await page.keyboard.press('Meta+Shift+/');
  const help = page.getByRole('dialog', { name: '鍵盤快捷鍵' });
  await help.waitFor();
  assert.match(await help.innerText(), /⌘/);
  await page.keyboard.press('Escape');
  await help.waitFor({ state: 'detached' });

  // A trackpad sends mouse moves even though the tablet's primary pointer is coarse.
  await caret('Keyboard alpha.');
  await block('Keyboard bravo.').hover();
  await page.waitForFunction(() => {
    const handle = document.querySelector('[data-block-target]');
    const target = document.querySelectorAll(
      '.yoopta-editor [data-yoopta-block-id]'
    )[1];
    return (
      handle?.getAttribute('data-block-target') ===
      target?.getAttribute('data-yoopta-block-id')
    );
  });
  await page.getByRole('button', { name: '區塊選單', exact: true }).click();
  await menu.waitFor();
  await page.keyboard.press('Escape');
  await page.reload();
  await block('Keyboard charlie. copy saved').waitFor();
  await block('Keyboard alpha.').locator('a strong, strong a').waitFor();
  await block('Keyboard alpha.').locator('s').waitFor();
  await block('Keyboard bravo.').locator('h2').waitFor();
  assert.deepEqual(await texts(), [
    'Keyboard alpha.',
    'Keyboard bravo.',
    'Keyboard charlie.',
    'Keyboard charlie. copy saved',
  ]);
  const stored = (await api(`page?id=${note.id}`)).post;
  assert.equal(stored.frontmatter.customKeyboard, 'keep');
  await delay(1000);
  console.log(
    `${device}: IP07 Cmd K/B/link/convert/duplicate/move/find/save/help, trackpad hover and reload passed`
  );
}
