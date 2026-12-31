import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { devices, webkit } from 'playwright';
import { createNotesHarness, waitSaved } from '../lib/notes-harness.mjs';
import { appErrors } from '../lib/page-errors.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-ios-selection-' });
const profiles = [
  ['iphone', devices['iPhone 13']],
  [
    'split',
    { ...devices['iPad Pro 11'], viewport: { width: 507, height: 900 } },
  ],
  ['ipad', devices['iPad Pro 11']],
  ['landscape', devices['iPad Pro 11 landscape']],
];
// Scripted DOM ranges and pointer sequences check our handlers, not native iOS handles.
const gesture = (target, type, pointerType = 'touch', extra = {}) =>
  target.evaluate(
    (element, { type, pointerType, extra }) => {
      const event = new PointerEvent(type, {
        bubbles: true,
        cancelable: true,
        pointerType,
        isPrimary: true,
        clientX: 120,
        clientY: 250,
        ...extra,
      });
      element.dispatchEvent(event);
      return event.defaultPrevented;
    },
    { type, pointerType, extra }
  );
const nativeContext = async (target, pointerType = 'touch') => {
  assert.equal(await gesture(target, 'pointerdown', pointerType), false);
  const prevented = await target.evaluate((element) => {
    const event = new MouseEvent('contextmenu', {
      bubbles: true,
      cancelable: true,
      clientX: 120,
      clientY: 250,
    });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  });
  await gesture(target, 'pointerup', pointerType);
  return prevented;
};
async function selectWord(page, leaf) {
  await leaf.tap();
  // The tap's own handling can still move the caret on a slow runner and
  // undo the range, so set it again until it holds.
  for (let i = 0; ; i++) {
    await leaf.evaluate((element) => {
      element.closest('[contenteditable]')?.focus();
      const node = element.firstChild;
      getSelection().setBaseAndExtent(node, 0, node, 9);
    });
    const held = await page
      .waitForFunction(() => getSelection()?.toString() === 'Selection', null, {
        timeout: 3000,
      })
      .then(() => true)
      .catch(() => false);
    if (held) break;
    if (i >= 5) throw new Error('the word selection never held');
  }
  await page.getByRole('toolbar', { name: '文字格式' }).waitFor();
}
try {
  for (const [name, options] of profiles) {
    const source = (
      await fixture.api('page', {
        frontmatter: {
          title: `Selection ${name}`,
          workspaceId: 'personal',
          custom: { keep: true },
        },
        markdown:
          'Selection alpha bravo charlie.\n\nSecond paragraph stays.\n\n[Linked text](https://example.com).\n\n<Unknown keep={{ value: "中文🙂" }} />\n',
      })
    ).post;
    const browser = await fixture.launch(webkit);
    const context = await browser.newContext(options);
    const page = await context.newPage();
    page.setDefaultTimeout(20000);
    const errors = [];
    page.on('pageerror', appErrors(errors, fixture.origin));
    const url = `${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(source.path)}`;
    await page.goto(url);
    const leaf = page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Selection alpha bravo charlie.' })
      .first();
    await leaf.waitFor();
    await waitSaved(page);
    if (options.viewport.width <= 640) {
      const history = page.getByRole('group', { name: '編輯歷史' });
      // The writing bar sits above the keyboard only while the text has the caret.
      assert.equal(
        await history.isVisible(),
        false,
        'writing bar while reading'
      );
      await leaf.tap();
      await history.waitFor();
      const bar = await page.locator('.cms-mobile-edit-actions').boundingBox();
      assert(
        bar.y + bar.height >= options.viewport.height - 1,
        'writing bar at the bottom'
      );
      assert.equal(
        await history
          .getByRole('button', { name: '撤銷', exact: true })
          .isDisabled(),
        true
      );
      assert.equal(
        await history
          .getByRole('button', { name: '重做', exact: true })
          .isDisabled(),
        true
      );
      for (const button of await history.getByRole('button').all()) {
        const bounds = await button.boundingBox();
        assert(bounds.width >= 44 && bounds.height >= 44);
      }
      await page.getByLabel('區塊工具', { exact: true }).tap();
      await page
        .getByRole('button', { name: 'Callout', exact: true })
        .waitFor();
      await page.getByLabel('區塊工具', { exact: true }).tap();
    }
    assert.equal(
      await nativeContext(leaf),
      false,
      `${name}: native text contextmenu`
    );
    await delay(750);
    assert.equal(await page.getByRole('menu', { name: '區塊操作' }).count(), 0);
    // Holding editable text beyond the old 650ms timer must still not open ours.
    await gesture(leaf, 'pointerdown');
    await delay(750);
    assert.equal(await page.getByRole('menu', { name: '區塊操作' }).count(), 0);
    await gesture(leaf, 'pointerup');
    assert.equal(
      await nativeContext(page.locator('.yoopta-editor a').first()),
      false
    );
    assert.equal(
      await nativeContext(page.getByLabel('筆記標題', { exact: true })),
      false
    );
    await selectWord(page, leaf);

    // Compatibility mouse events after touch/Pencil must not paint a desktop range.
    for (const pointerType of ['touch', 'pen']) {
      await gesture(leaf, 'pointerdown', pointerType);
      await leaf.evaluate((element) => {
        const node = element.firstChild;
        getSelection().setBaseAndExtent(node, 0, node, 9);
        const rect = element.getBoundingClientRect();
        element.dispatchEvent(
          new MouseEvent('mousedown', {
            bubbles: true,
            cancelable: true,
            button: 0,
            clientX: rect.left + 8,
            clientY: rect.top + 8,
          })
        );
        document.dispatchEvent(
          new MouseEvent('mousemove', {
            bubbles: true,
            cancelable: true,
            buttons: 1,
            clientX: rect.left + 120,
            clientY: rect.bottom + 60,
          })
        );
        document.dispatchEvent(
          new MouseEvent('mouseup', { bubbles: true, cancelable: true })
        );
      });
      await gesture(leaf, 'pointerup', pointerType);
      assert.equal(
        await page.evaluate(() => getSelection().toString()),
        'Selection'
      );
    }
    await page.getByRole('toolbar', { name: '文字格式' }).waitFor();
    const box = await page
      .getByRole('toolbar', { name: '文字格式' })
      .boundingBox();
    assert(
      box && box.x >= 0 && box.x + box.width <= options.viewport.width + 1
    );
    await mkdir('agent-screenshots', { recursive: true });
    if (name === 'iphone')
      await page.screenshot({
        path: 'agent-screenshots/ios-selection-toolbar.png',
      });
    await page
      .getByRole('toolbar', { name: '文字格式' })
      .getByRole('button', { name: '粗體', exact: true })
      .tap();
    await page
      .locator('.yoopta-editor strong')
      .filter({ hasText: 'Selection' })
      .waitFor();
    const saved = await fixture.saved(source.id, (post) =>
      post.markdown.includes('**Selection**')
    );
    await waitSaved(page);
    assert(saved.markdown.includes('Second paragraph stays.'));
    assert(saved.markdown.includes('<Unknown keep={{ value: "中文🙂" }} />'));
    assert.deepEqual(saved.frontmatter.custom, source.frontmatter.custom);

    if (options.viewport.width <= 640) {
      const history = page.getByRole('group', { name: '編輯歷史' });
      const undo = history.getByRole('button', { name: '撤銷', exact: true });
      const redo = history.getByRole('button', { name: '重做', exact: true });
      await undo.tap();
      await fixture.saved(
        source.id,
        (post) => !post.markdown.includes('**Selection**')
      );
      await waitSaved(page);
      await redo.tap();
      await fixture.saved(source.id, (post) =>
        post.markdown.includes('**Selection**')
      );
      await waitSaved(page);
      await page
        .locator('.yoopta-editor [data-yoopta-block-id]')
        .filter({ hasText: 'alpha bravo charlie.' })
        .first()
        .tap();
      await page.getByLabel('區塊工具', { exact: true }).tap();
      await page.getByRole('button', { name: 'Callout', exact: true }).tap();
      const withCallout = await fixture.saved(source.id, (post) =>
        post.markdown.includes('> [!NOTE]')
      );
      // Inserted below the paragraph being edited, not above it.
      const order = ['charlie.', '> [!NOTE]', 'Second paragraph stays.'].map(
        (text) => withCallout.markdown.indexOf(text)
      );
      assert(order[0] < order[1] && order[1] < order[2], withCallout.markdown);
      assert.equal(
        await page.locator('.cms-block-tools').getAttribute('open'),
        null
      );
      await waitSaved(page);
      await undo.tap();
      await fixture.saved(
        source.id,
        (post) => !post.markdown.includes('> [!NOTE]')
      );
      await waitSaved(page);
      await page
        .locator('[data-yoopta-block-id]')
        .filter({ hasText: 'Selection alpha bravo charlie.' })
        .first()
        .locator('[data-slate-string]')
        .first()
        .tap();
      const menuButton = page.locator('.cms-touch-block-menu:visible').first();
      await menuButton.waitFor();
      const bounds = await menuButton.boundingBox();
      assert(bounds.width >= 44 && bounds.height >= 44);
      await menuButton.tap();
      const menu = page.getByRole('menu', { name: '區塊操作' });
      await menu.waitFor();
      await menu
        .getByRole('menuitem', { name: '多選區塊', exact: true })
        .click();
      await page
        .getByRole('button', { name: '選取第 2 個區塊', exact: true })
        .tap();
      await page
        .getByRole('button', { name: '選取第 3 個區塊', exact: true })
        .tap();
      await page
        .getByRole('group', { name: '已選取區塊' })
        .getByText('已選取 3 個區塊', { exact: true })
        .waitFor();
      await page
        .getByRole('button', { name: '取消區塊選取', exact: true })
        .tap();
    }
    // Phones keep the source toggle in the "…" menu.
    if (options.viewport.width <= 640)
      await page.getByLabel('筆記工具', { exact: true }).tap();
    await page.getByRole('button', { name: 'MDX 原始碼', exact: true }).click();
    assert.equal(
      await nativeContext(page.getByLabel('MDX 原始碼', { exact: true })),
      false
    );
    assert.equal(
      await page.getByRole('menu', { name: '工作區操作' }).count(),
      0
    );
    assert.equal(
      await page.evaluate(
        () => document.documentElement.scrollWidth > innerWidth + 1
      ),
      false
    );
    assert.equal(
      (await fixture.api(`page?id=${source.id}`)).post.markdown,
      saved.markdown
    );
    const locked = (
      await fixture.api('page', {
        frontmatter: {
          title: `Readonly ${name}`,
          workspaceId: 'personal',
          locked: true,
        },
        markdown: 'Readonly text can still be selected.\n',
      })
    ).post;
    await page.goto(
      `${fixture.origin}/app?workspace=personal&path=${encodeURIComponent(locked.path)}`
    );
    const readonlyLeaf = page
      .locator('[data-slate-string]')
      .filter({ hasText: 'Readonly text can still be selected.' })
      .first();
    await readonlyLeaf.waitFor();
    assert.equal(
      await nativeContext(readonlyLeaf),
      false,
      'Readonly text keeps the native copy menu'
    );

    assert.deepEqual(errors, []);
    console.log(
      `${name}: native text/link/title/source context, no competing timer or compatibility drag, touch formatting and explicit block actions passed`
    );
    await browser.close();
  }
} finally {
  await fixture.close();
}
