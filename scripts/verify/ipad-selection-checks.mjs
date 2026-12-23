import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

export async function checkIpadSelection({ page, api, origin, device }) {
  const note = (
    await api('page', {
      frontmatter: { title: `iPad selection ${device}`, workspaceId: 'blog' },
      markdown:
        'Selection alpha bravo charlie.\n\nSecond paragraph stays.\n\n[Linked text](https://example.com).\n',
    })
  ).post;
  await delay(1000);
  await page.goto(
    `${origin}/app?workspace=blog&path=${encodeURIComponent(note.path)}`
  );
  const leaf = page
    .locator('[data-slate-string]')
    .filter({ hasText: 'Selection alpha bravo charlie.' });
  await leaf.waitFor();
  await leaf.tap();
  // Slate adopts the tapped caret asynchronously; a key within ~50 ms meets an
  // empty model selection that it writes back to the DOM (no person is that fast).
  await delay(200);
  await page.keyboard.press('Meta+ArrowLeft');
  await delay(100);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('Shift+ArrowRight');
    await delay(30);
  }
  const toolbar = page.getByRole('toolbar', { name: '文字格式' });
  await toolbar.waitFor();
  const geometry = await page.evaluate(() => ({
    selection: getSelection().getRangeAt(0).getBoundingClientRect().toJSON(),
    toolbar: document
      .querySelector('.cms-format-toolbar')
      .getBoundingClientRect()
      .toJSON(),
  }));
  assert(
    geometry.toolbar.top >= geometry.selection.bottom + 31,
    `${device}: touch toolbar leaves handle room below selection`
  );
  const selected = await page.evaluate(() => getSelection().toString());
  const gesture = (type, fingers) =>
    leaf.evaluate(
      (element, { type, fingers }) => {
        const event = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(event, 'touches', {
          value: Array.from({ length: fingers }, (_, identifier) => ({
            identifier,
            target: element,
          })),
        });
        element.dispatchEvent(event);
        return event.defaultPrevented;
      },
      { type, fingers }
    );
  assert.equal(await gesture('touchstart', 2), false);
  await toolbar.waitFor({ state: 'hidden' });
  assert.equal(await gesture('touchend', 1), false);
  await delay(300);
  assert.equal(
    await toolbar.isVisible(),
    false,
    'one remaining finger keeps toolbar hidden'
  );
  assert.equal(await gesture('touchcancel', 0), false);
  await toolbar.waitFor();
  assert.equal(await page.evaluate(() => getSelection().toString()), selected);

  const native = await leaf.evaluate((element) => {
    element.dispatchEvent(
      new PointerEvent('pointerdown', {
        bubbles: true,
        pointerType: 'touch',
        isPrimary: true,
      })
    );
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 200,
      clientY: 200,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  assert.equal(native, false, 'touch text contextmenu belongs to Safari');
  assert.equal(
    await page.locator('.yoopta-editor a').evaluate((element) => {
      element.dispatchEvent(
        new PointerEvent('pointerdown', {
          bubbles: true,
          pointerType: 'touch',
          isPrimary: true,
        })
      );
      const event = new MouseEvent('contextmenu', {
        bubbles: true,
        cancelable: true,
      });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    }),
    false,
    'touch link contextmenu also belongs to Safari'
  );
  assert.equal(await page.getByRole('menu', { name: '區塊操作' }).count(), 0);
  // Toolbar actions themselves must remain tappable, despite touchstart hiding
  // the toolbar when selection handles or the page are being manipulated.
  await toolbar.getByRole('button', { name: '粗體', exact: true }).tap();
  await page.locator('.yoopta-editor strong').waitFor();
  await page.keyboard.press('Escape');
  await page
    .locator('.yoopta-editor [data-yoopta-block-id]')
    .filter({ hasText: 'Selection alpha bravo charlie.' })
    .click({ button: 'right' });
  await page.getByRole('menu', { name: '區塊操作' }).waitFor();
  await page.keyboard.press('Escape');
  await delay(1100);
  await page.reload();
  await page.locator('.yoopta-editor strong').waitFor();
  assert.match(
    await page.locator('.yoopta-editor').innerText(),
    /Second paragraph stays\./
  );
  await delay(1000);
  console.log(
    `${device}: IP05 lower-side toolbar, handle gap, passive multi-touch/cancel, native text contextmenu, toolbar tap, mouse menu and reload passed`
  );
}
