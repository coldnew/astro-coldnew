import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startStaticPreview } from '../publish/static-preview.mjs';

const preview = await startStaticPreview();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    await page.goto(
      `${preview.origin}/blog/android-things-學習筆記-gpio-輸出控制/`
    );
    const grid = page.locator('.note-image-grid');
    await grid.scrollIntoViewIfNeeded();
    await page.waitForFunction(
      () =>
        Array.from(document.querySelectorAll('.note-image-grid img')).length ===
          2 &&
        Array.from(document.querySelectorAll('.note-image-grid img')).every(
          (img) => img.naturalWidth > 0
        )
    );
    assert.deepEqual(
      await grid.locator('.note-image-cell-title').allTextContents(),
      ['麵包板連線', '電路連接']
    );
    const first = await grid.locator('.note-image-cell').nth(0).boundingBox(),
      second = await grid.locator('.note-image-cell').nth(1).boundingBox();
    if (width > 600)
      assert(
        Math.abs(first.y - second.y) < 2 && second.x > first.x + first.width,
        'Desktop images sit side by side'
      );
    else
      assert(
        second.y >= first.y + first.height && Math.abs(first.x - second.x) < 2,
        'Mobile images retain order and stack'
      );
    assert((await grid.boundingBox()).width <= width);
    await mkdir('agent-screenshots', { recursive: true });
    await grid.screenshot({
      path: `agent-screenshots/image-grid-public-${width}.png`,
    });
  }
  assert.deepEqual(errors, []);
  console.log(
    'Published GPIO ImageGrid: actual assets, captions, desktop columns and mobile stacking passed.'
  );
} finally {
  await browser.close();
  await preview.close();
}
