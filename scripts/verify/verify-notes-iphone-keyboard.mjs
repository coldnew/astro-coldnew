import assert from 'node:assert/strict';
import { devices, webkit } from 'playwright';
import { createNotesHarness } from '../lib/notes-harness.mjs';

const fixture = await createNotesHarness({ prefix: 'notes-iphone-keyboard-' });
try {
  const post = (
    await fixture.api('page', {
      frontmatter: { title: 'iPhone 鍵盤視窗', workspaceId: 'blog' },
      markdown: Array.from(
        { length: 20 },
        (_, index) => `第 ${index + 1} 段可編輯文字。`
      ).join('\n\n'),
    })
  ).post;
  const browser = await fixture.launch(webkit);
  try {
    const context = await browser.newContext(devices['iPhone 13']);
    const page = await context.newPage();
    await page.goto(
      `${fixture.origin}/app?workspace=blog&path=${encodeURIComponent(post.path)}`
    );
    const last = page.locator('.yoopta-editor [data-slate-editor]').last();
    await last.waitFor();
    await last.click();
    await page.keyboard.press('Meta+ArrowRight');

    const keyboardView = async (height, offsetTop, event = 'resize') => {
      await page.evaluate(
        ({ height, offsetTop, event }) => {
          for (const [key, value] of Object.entries({ height, offsetTop }))
            Object.defineProperty(visualViewport, key, {
              configurable: true,
              value,
            });
          visualViewport.dispatchEvent(new Event(event));
        },
        { height, offsetTop, event }
      );
    };
    const caret = async () =>
      page.evaluate(() => {
        const rect = getSelection().getRangeAt(0).getBoundingClientRect();
        return { top: rect.top, bottom: rect.bottom };
      });
    await keyboardView(300, 0);
    await page.waitForFunction(() => {
      const rect = getSelection().getRangeAt(0).getBoundingClientRect();
      return rect.top >= 14 && rect.bottom <= 286;
    });
    assert((await caret()).bottom <= 286);
    const pannedScroll = await page.evaluate(() => scrollY);
    await keyboardView(300, 300, 'scroll');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => scrollY), pannedScroll);
    await keyboardView(300, 0, 'scroll');
    const selectVisibleText = async () => {
      await page.evaluate(() => {
        const text = [
          ...document.querySelectorAll('.yoopta-editor [data-slate-string]'),
        ].at(-1);
        window.scrollBy(0, text.getBoundingClientRect().top - 110);
        const node = text.firstChild;
        getSelection().setBaseAndExtent(node, 0, node, 3);
        document.dispatchEvent(new Event('selectionchange'));
      });
      assert((await page.evaluate(() => getSelection().toString())).length > 0);
    };
    await selectVisibleText();
    const toolbar = page.locator('.cms-format-toolbar');
    await toolbar.waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
      const toolbar = document.querySelector('.cms-format-toolbar');
      if (!toolbar) return false;
      const rect = toolbar.getBoundingClientRect();
      return (
        rect.left >= 0 &&
        rect.right <= 390 &&
        rect.top >= 7 &&
        rect.bottom <= 293
      );
    });
    const readingScroll = await page.evaluate(() => scrollY);
    await keyboardView(300, 0, 'scroll');
    await page.waitForTimeout(200);
    assert.equal(await page.evaluate(() => scrollY), readingScroll);
    await keyboardView(await page.evaluate(() => innerHeight), 0);
    await page.waitForFunction(
      () => document.querySelector('[data-keyboard-spacer]')?.offsetHeight === 0
    );
    await page.evaluate(() => {
      getSelection().removeAllRanges();
      document.dispatchEvent(new Event('selectionchange'));
    });
    await page.setViewportSize({ width: 320, height: 568 });
    await last.click();
    await page.keyboard.press('Meta+ArrowRight');
    await keyboardView(260, 0);
    await page.waitForFunction(() => {
      const rect = getSelection().getRangeAt(0).getBoundingClientRect();
      return rect.top >= 14 && rect.bottom <= 246;
    });
    await selectVisibleText();
    await toolbar.waitFor({ state: 'visible' });
    await page.waitForFunction(() => {
      const rect = document
        .querySelector('.cms-format-toolbar')
        .getBoundingClientRect();
      return (
        rect.left >= 0 &&
        rect.right <= 320 &&
        rect.top >= 7 &&
        rect.bottom <= 253
      );
    });
    const longTitle = (
      await fixture.api('page', {
        frontmatter: {
          title: '手機標題超過數行時鍵盤焦點仍須可見'.repeat(4),
          workspaceId: 'blog',
        },
        markdown: '標題焦點測試。\n',
      })
    ).post;
    await page.goto(
      `${fixture.origin}/app?workspace=blog&path=${encodeURIComponent(longTitle.path)}`
    );
    const title = page.getByRole('textbox', { name: '筆記標題' });
    await title.waitFor();
    await title.click();
    await title.evaluate((element) => element.setSelectionRange(0, 0));
    await keyboardView(260, 0);
    await page.waitForFunction(
      () => document.querySelector('[data-keyboard-spacer]')?.offsetHeight > 100
    );
    const titleTop = await title.evaluate(
      (element) => element.getBoundingClientRect().top
    );
    assert(
      titleTop >= 8,
      `start of long title hidden above keyboard view: ${titleTop}`
    );
    await title.evaluate((element) =>
      element.setSelectionRange(element.value.length, element.value.length)
    );
    await keyboardView(260, 0);
    await page.waitForFunction(
      () =>
        document.querySelector('.cms-note-title')?.getBoundingClientRect()
          .bottom <= 252
    );
    console.log(
      'iPhone 390/320px caret, long title, selection toolbar and keyboard close passed'
    );
  } finally {
    await browser.close();
  }
} finally {
  await fixture.close();
}
