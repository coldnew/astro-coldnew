import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';
import { startStaticPreview } from '../publish/static-preview.mjs';

const server = await startStaticPreview();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 1000 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const talk = '/blog/coscup-2013-org-mode---emacs-下的瑞士軍刀-投影片/';
  await page.goto(new URL(talk, server.origin).href);
  await page.locator('astro-island:not([ssr])').first().waitFor();
  assert.deepEqual(
    errors,
    [],
    'Article hydration must survive HTML compression'
  );
  const buttons = page.locator('.note-link-buttons a');
  assert.equal(await buttons.count(), 2);
  assert.equal(await buttons.nth(0).innerText(), '投影片線上看');
  assert.equal(await buttons.nth(1).innerText(), '投影片與範例程式');
  assert.equal(
    await buttons.nth(0).getAttribute('href'),
    'http://coldnew.github.io/slides/COSCUP2013_org-mode/slide.html'
  );
  assert.equal(
    await buttons.nth(1).getAttribute('href'),
    'https://github.com/coldnew/COSCUP2013_org-mode'
  );
  let boxes = await buttons.evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })
  );
  assert(boxes[0].x < boxes[1].x && Math.abs(boxes[0].y - boxes[1].y) < 2);
  await mkdir('agent-screenshots', { recursive: true });
  await page
    .locator('.note-link-buttons')
    .screenshot({ path: 'agent-screenshots/coscup-buttons-desktop.png' });
  await page.locator('select[aria-label="網站外觀"]').selectOption('dark');
  await page.reload();
  assert(
    await page.locator('html').evaluate((n) => n.classList.contains('dark'))
  );
  await page.setViewportSize({ width: 390, height: 844 });
  boxes = await buttons.evaluateAll((nodes) =>
    nodes.map((n) => {
      const r = n.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    })
  );
  assert(boxes[1].y >= boxes[0].y + boxes[0].height);
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth
    ),
    true
  );
  await page
    .locator('.note-link-buttons')
    .screenshot({ path: 'agent-screenshots/coscup-buttons-mobile-dark.png' });
  await page.locator('select[aria-label="網站外觀"]').selectOption('system');
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForFunction(() =>
    document.documentElement.classList.contains('light')
  );
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForFunction(() =>
    document.documentElement.classList.contains('dark')
  );
  await page.goto(
    new URL(
      '/blog/修正-emacs-在-x11-下不能使用中文輸入法的問題/',
      server.origin
    ).href
  );
  assert((await page.locator('[data-code-kind="eix-package"]').count()) > 0);
  const token = page.locator('[data-code-kind="eix-package"]').first();
  const dark = await token.evaluate((n) => getComputedStyle(n).color);
  await page.locator('select[aria-label="網站外觀"]').selectOption('light');
  const light = await token.evaluate((n) => getComputedStyle(n).color);
  assert.notEqual(light, dark);
  for (const theme of ['light', 'dark']) {
    await page.locator('select[aria-label="網站外觀"]').selectOption(theme);
    const contrasts = await page
      .locator('[data-code-kind^="eix-"]')
      .evaluateAll((nodes) => {
        const luminance = (color) => {
          const channels = color
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number)
            .map((n) => {
              const v = n / 255;
              return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
            });
          return (
            channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722
          );
        };
        return nodes.map((node) => {
          let surface = node;
          while (
            surface.parentElement &&
            getComputedStyle(surface).backgroundColor === 'rgba(0, 0, 0, 0)'
          )
            surface = surface.parentElement;
          const a = luminance(getComputedStyle(node).color);
          const b = luminance(getComputedStyle(surface).backgroundColor);
          return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        });
      });
    assert(
      contrasts.every((ratio) => ratio >= 4.5),
      `${theme}: minimum contrast ${Math.min(...contrasts)}`
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth
      )
    );
  }
  console.log(
    'COSCUP links, desktop/mobile layout, theme persistence/system changes and eix dual colors OK'
  );
} finally {
  await browser.close();
  await server.close();
}
