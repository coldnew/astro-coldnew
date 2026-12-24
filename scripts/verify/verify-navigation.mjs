import assert from 'node:assert/strict';
import path from 'node:path';
import { chromium } from 'playwright';
import { isPublicFile } from '../content/content-policy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';
import { generatedContentDir } from '../workspace/workspace-paths.mjs';

const preview = await startStaticPreview();
let browser;
try {
  const root = path.join(generatedContentDir(), 'blog');
  const all = await createContentStore(root).list();
  const publicPosts = all.filter(
    (post) =>
      post.published &&
      !post.deletedAt &&
      isPublicFile(path.join(root, post.path), path.dirname(root))
  );
  const privateTitles = all
    .filter((post) => !post.published || post.deletedAt)
    .map((post) => post.title);
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({
    viewport: { width: 1200, height: 900 },
  });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const verified = new Set();
  async function verifyLinks(links) {
    for (const href of links) {
      if (!href.startsWith('/') || verified.has(href)) continue;
      const response = await page.request.get(preview.origin + href);
      assert.equal(
        response.status(),
        200,
        `Broken public navigation link: ${href}`
      );
      verified.add(href);
    }
  }
  async function load(url) {
    const response = await page.goto(preview.origin + url);
    assert.equal(response.status(), 200, `Missing public page: ${url}`);
    await page.locator('astro-island:not([ssr])').first().waitFor();
    assert.deepEqual(errors, [], `Client hydration failed: ${url}`);
  }
  const omni = '/blog/使用-omniroute-建置自己的-llm-gateway/';
  for (const url of [
    '/',
    '/page/2/',
    '/archives/',
    '/categories/',
    '/tags/',
    '/about/',
    omni,
  ]) {
    await load(url);
    const before = await page.locator('main article').first().boundingBox();
    const toggle = page.getByRole('button', {
      name: 'Open sidebar',
      exact: true,
    });
    await toggle.click();
    const drawer = page.getByRole('dialog', { name: '網站導覽', exact: true });
    assert.ok(await drawer.isVisible());
    assert.equal(
      Number(await drawer.locator('[data-stat="posts"] strong').textContent()),
      publicPosts.length,
      `Stats are scoped to the current page: ${url}`
    );
    const text = await drawer.innerText();
    for (const title of privateTitles)
      assert.ok(!text.includes(title), `Private title in navigation: ${title}`);
    assert.equal(
      await drawer.locator('.blog-current-series').count(),
      0,
      'Unrelated series shown on a general page'
    );
    assert.equal(
      await drawer.locator('a[href^="/blog/"]').count(),
      0,
      'Full article list returned to the sidebar'
    );
    await verifyLinks(
      await drawer
        .locator('a[href]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    );
    const after = await page.locator('main article').first().boundingBox();
    assert.equal(after.x, before.x);
    assert.equal(after.width, before.width);
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.ok(
      await toggle.evaluate((element) => element === document.activeElement),
      'Drawer did not restore opener focus'
    );
    console.log(`Public navigation OK: ${url}`);
  }
  for (const [url, prefix] of [
    ['/categories/', '/categories/'],
    ['/tags/', '/tags/'],
  ]) {
    await load(url);
    await verifyLinks(
      await page
        .locator(`main a[href^="${prefix}"]`)
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    );
  }
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: 1000 });
    await load('/');
    const mainNav = page.getByRole('navigation', {
      name: width < 1024 ? '文章導覽' : 'Main navigation',
      exact: true,
    });
    await mainNav.getByRole('link', { name: '分類', exact: true }).click();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    await page
      .locator('main a')
      .filter({ hasText: 'Android Things 學習筆記 (Raspberry Pi 3)' })
      .click();
    const parts = await page.locator('.blog-article-list a').allTextContents();
    assert.deepEqual(parts, [
      '介紹',
      'Raspberry Pi 3 安裝 OS',
      'GPIO 的輸出控制',
    ]);
    await page.locator('.blog-article-list a').first().click();
    await page.locator('astro-island:not([ssr])').first().waitFor();
    const categoryLinks = await page
      .locator('main a[href^="/categories/"]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
    assert(categoryLinks.length > 0);
    assert.equal(new Set(categoryLinks).size, 1);
    const adjacent = page.getByRole('navigation', {
      name: '系列前後篇',
      exact: true,
    });
    assert.equal(await adjacent.locator('a[rel=prev]').count(), 0);
    assert.equal(await adjacent.locator('a[rel=next]').count(), 1);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth + 1
      )
    );
    await page.screenshot({
      path: `agent-screenshots/android-category-${width}.png`,
    });
    console.log(
      `Android Things discovery: home → category → ordered series → first/next article passed at ${width}px`
    );
  }
  await page.goto(`${preview.origin}/series/coding-agent-cpp/`);
  await page.waitForURL('**/categories/**');
  await page.locator('astro-island:not([ssr])').first().waitFor();
  const parts = await page
    .locator('.blog-article-list a')
    .evaluateAll((links) =>
      links.map((link) => ({
        url: link.getAttribute('href'),
        title: link.textContent,
      }))
    );
  assert.equal(parts.length, 3);
  assert.deepEqual(
    parts.map((part) => part.title),
    ['從 curl 呼叫開始', 'CMake 專案的建立', '簡單的 chat 程式']
  );
  for (let index = 0; index < parts.length; index++) {
    await load(parts[index].url);
    await page
      .getByRole('button', { name: 'Open sidebar', exact: true })
      .click();
    const series = page.getByRole('navigation', {
      name: '目前系列',
      exact: true,
    });
    assert.equal(await series.locator('li a').count(), 3);
    assert.equal(
      await series.locator('a[aria-current="page"]').textContent(),
      parts[index].title
    );
    await verifyLinks(
      await series
        .locator('a[href]')
        .evaluateAll((links) => links.map((link) => link.getAttribute('href')))
    );
    await page.keyboard.press('Escape');
    const adjacent = page.getByRole('navigation', {
      name: '系列前後篇',
      exact: true,
    });
    assert.equal(
      await adjacent.locator('a[rel=prev]').count(),
      index > 0 ? 1 : 0
    );
    assert.equal(
      await adjacent.locator('a[rel=next]').count(),
      index < parts.length - 1 ? 1 : 0
    );
    if (index > 0)
      assert.equal(
        await adjacent.locator('a[rel=prev]').getAttribute('href'),
        parts[index - 1].url
      );
    if (index < parts.length - 1)
      assert.equal(
        await adjacent.locator('a[rel=next]').getAttribute('href'),
        parts[index + 1].url
      );
    console.log(`Series continuation OK: ${parts[index].title}`);
  }
  await load(omni);
  const related = await page
    .locator('.blog-continue-reading ul a')
    .evaluateAll((links) => links.map((link) => link.getAttribute('href')));
  assert.ok(related.length > 0 && related.length <= 3);
  assert.equal(new Set(related).size, related.length);
  assert.ok(!related.includes(omni));
  await verifyLinks(related);
  await page.setViewportSize({ width: 390, height: 844 });
  const opener = page.getByRole('button', {
    name: 'Open sidebar',
    exact: true,
  });
  await opener.click();
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Tab');
    assert.ok(
      await page
        .locator('dialog')
        .evaluate((element) => element.contains(document.activeElement)),
      'Tab escaped native navigation dialog'
    );
  }
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press('Shift+Tab');
    assert.ok(
      await page
        .locator('dialog')
        .evaluate((element) => element.contains(document.activeElement)),
      'Shift+Tab escaped navigation dialog'
    );
  }
  await page.keyboard.press('Escape');
  assert.ok(
    await opener.evaluate((element) => element === document.activeElement)
  );
  await opener.click();
  await page.mouse.click(382, 30);
  await page
    .getByRole('dialog', { name: '網站導覽', exact: true })
    .waitFor({ state: 'hidden' });
  await page.keyboard.press('Control+k');
  const input = page.getByPlaceholder('搜尋文章…');
  await input.waitFor();
  await input.fill('OmniRoute');
  await page
    .getByRole('dialog')
    .getByRole('link')
    .filter({ hasText: '使用 OmniRoute 建置自己的 LLM Gateway' })
    .first()
    .waitFor();
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('dialog').count(), 0);
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth + 1
    )
  );
  await opener.click();
  await page
    .getByRole('dialog', { name: '網站導覽', exact: true })
    .getByRole('navigation', { name: '探索', exact: true })
    .getByRole('link', { name: '文章分類', exact: true })
    .click();
  await page.waitForURL('**/categories/');
  await page.locator('astro-island:not([ssr])').first().waitFor();
  assert.equal(await page.locator('a[href^="/topics/"]').count(), 0);
  assert.equal(await page.locator('a[href^="/series/"]').count(), 0);
  assert.equal(
    (await page.request.get(`${preview.origin}/topics/`)).status(),
    404
  );
  assert.equal(
    (await page.request.get(`${preview.origin}/topics/clojure/`)).status(),
    404
  );
  assert.deepEqual(errors, [], 'Navigation generated browser errors');
  console.log(
    `Mobile focus, overlay dismissal, search and ${verified.size} internal links OK`
  );
} finally {
  await browser?.close();
  await preview.close();
}
