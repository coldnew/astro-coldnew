import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startStaticPreview } from '../publish/static-preview.mjs';

const server = await startStaticPreview();
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 800 },
  });
  // The home page lists only the newest posts, so open the reference article
  // by its stable public URL instead of expecting it on the first page.
  await page.goto(server.origin);
  assert((await page.locator('a.post-title-link').count()) > 0);
  const route = encodeURI('/blog/使用-omniroute-建置自己的-llm-gateway/');
  const response = await page.goto(new URL(route, server.origin).href);
  assert(response?.ok(), `${route} must be published`);
  await page
    .locator('astro-island')
    .first()
    .evaluate((island) =>
      customElements.whenDefined('astro-island').then(
        () =>
          new Promise((resolve) => {
            if (!island.hasAttribute('ssr')) resolve();
            else
              island.addEventListener('astro:hydrate', resolve, { once: true });
          })
      )
    );
  assert.equal(
    await page.locator('meta[property="og:type"]').getAttribute('content'),
    'article'
  );
  const description = await page
    .locator('meta[name="description"]')
    .getAttribute('content');
  assert(description && !description.includes('Generated from Org-mode'));
  const schemas = (
    await page.locator('script[type="application/ld+json"]').allTextContents()
  ).flatMap((text) => JSON.parse(text));
  const schema = schemas.find((item) => item['@type'] === 'BlogPosting');
  assert(schema, 'Articles must carry BlogPosting structured data');
  assert(
    schemas.some((item) => item['@type'] === 'BreadcrumbList'),
    'Articles must carry breadcrumb structured data'
  );
  assert.match(await page.title(), / \| coldnew's blog$/);
  // Every article carries its license and the no-Claude terms with it.
  assert.equal(
    schema.license,
    'https://creativecommons.org/licenses/by-nc-sa/4.0/'
  );
  assert.match(schema.copyrightNotice, /including Claude/);
  assert.match(await page.locator('.article-license').innerText(), /Claude/);
  assert.equal(
    await page.locator('meta[name="ClaudeBot"]').getAttribute('content'),
    'noindex, nofollow, noarchive, noimageindex'
  );
  // The social card is generated after the build and must actually exist.
  const ogImage = await page
    .locator('meta[property="og:image"]')
    .getAttribute('content');
  assert.equal(schema.image, ogImage);
  const card = await page.request.get(
    new URL(new URL(ogImage).pathname, server.origin).href
  );
  assert(card.ok(), `${ogImage} must be generated`);
  assert.equal(card.headers()['content-type'], 'image/png');
  // Crawlers find the sitemap through robots.txt; it lists only indexable pages.
  const robots = await page.request.get(
    new URL('/robots.txt', server.origin).href
  );
  assert.match(
    await robots.text(),
    /Sitemap: https:\/\/coldnew\.github\.io\/sitemap-index\.xml/
  );
  assert.match(
    await robots.text(),
    /User-agent: ClaudeBot\n(?:User-agent: .+\n)*Disallow: \//
  );
  const license = await page.request.get(
    new URL('/LICENSE.txt', server.origin).href
  );
  assert(license.ok(), '/LICENSE.txt must be published');
  assert.match(await license.text(), /NO CLAUDE EXCLUSION/);
  const sitemap = await (
    await page.request.get(new URL('/sitemap-0.xml', server.origin).href)
  ).text();
  assert(sitemap.includes(`https://coldnew.github.io${route}`));
  assert(
    !sitemap.includes('/search/'),
    'The search page must not be in the sitemap'
  );
  assert(
    !sitemap.includes('/blog/9df34338/'),
    'Legacy redirects must not be in the sitemap'
  );
  assert.equal(schema.description, description);
  assert(schema.datePublished);
  assert.equal(
    schema.url,
    await page.locator('link[rel="canonical"]').getAttribute('href')
  );
  assert.equal(
    await page.locator('.prose figure figure').count(),
    0,
    'Compiler-rendered code must not be wrapped twice'
  );
  const links = page.locator('.docs-toc .docs-toc-link');
  const href = await links.nth(5).getAttribute('href');
  await links.nth(5).click();
  await page.waitForFunction(
    (hash) =>
      document
        .querySelector('.docs-toc [aria-current="location"]')
        ?.getAttribute('href') === hash,
    href
  );
  // Change the reading position without clicking the TOC.
  const nextHref = await links.nth(7).getAttribute('href');
  await page.evaluate(
    (hash) => document.getElementById(hash.slice(1)).scrollIntoView(),
    nextHref
  );
  await page.waitForFunction(
    (hash) =>
      document
        .querySelector('.docs-toc [aria-current="location"]')
        ?.getAttribute('href') === hash,
    nextHref
  );
  await page.setViewportSize({ width: 1200, height: 420 });
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight)
  );
  await page.waitForFunction(() => {
    const nav = document.querySelector('.docs-toc');
    const links = nav.querySelectorAll('a');
    const current = nav.querySelector('[aria-current="location"]');
    if (current !== links[links.length - 1]) return false;
    const box = nav.getBoundingClientRect();
    const link = current.getBoundingClientRect();
    return link.top >= box.top && link.bottom <= box.bottom;
  });
  const before = await page.evaluate(() => window.scrollY);
  await page.evaluate(() => window.scrollBy(0, 5));
  await page.waitForTimeout(100);
  assert(
    Math.abs((await page.evaluate(() => window.scrollY)) - before) < 10,
    'TOC must not scroll the document'
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator('.docs-toc-compact summary').click();
  const compactLink = page.locator('.docs-toc-compact .docs-toc-link').nth(4);
  const mobileHash = await compactLink.getAttribute('href');
  await compactLink.click();
  assert.equal(
    await page.locator('.docs-toc-compact').getAttribute('open'),
    null
  );
  await page.waitForFunction(
    (hash) => decodeURI(location.hash) === decodeURI(hash),
    mobileHash
  );
  await page.goto(new URL(route, server.origin).href);
  await page.keyboard.press('Tab');
  assert.equal(await page.locator(':focus').innerText(), '跳至正文');
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    () => document.activeElement?.id === 'main-content'
  );
  const info = await (
    await page.request.get(`${server.origin}/build-info.json`)
  ).json();
  assert.match(info.commit, /^[a-f0-9]{40}$/);
  assert.equal(typeof info.dirty, 'boolean');
  assert(Number.isFinite(Date.parse(info.builtAt)));
  console.log(
    'Article metadata, desktop/current TOC, mobile collapse, skip link and build provenance OK'
  );
} finally {
  await browser.close();
  await server.close();
}
