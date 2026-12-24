import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright';
import registry from '../../src/data/legacy-series.json';
import { getContinueReading, getSeries } from '../../src/lib/blog-navigation';
import {
  blogSlug,
  createPublicationStore,
} from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';
import { publicationDir } from '../workspace/workspace-paths.mjs';

const pubs = await createPublicationStore(publicationDir(), {
  notesRoot: 'workspace/pages',
}).active();
const entries = pubs.map((entry) => ({
  id: blogSlug(entry.exportPath),
  data: entry.data.metadata,
}));
const series = getSeries(entries);
for (const group of registry) {
  const found = series.find((series) => series.slug === group.slug);
  assert(found, group.category);
  for (const source of group.sources) {
    const pub = pubs.find((pub) => pub.pageId === source.pageId);
    if (pub) assert.equal(pub.data.metadata.series, group.slug, source.file);
  }
  const categoryHtml = await readFile(
    path.join('dist/categories', group.category, 'index.html'),
    'utf8'
  );
  assert(
    categoryHtml.includes(group.title) || categoryHtml.includes(group.category),
    `Category missing series: ${group.category}`
  );
  const html = await readFile(
    path.join('dist/series', group.slug, 'index.html'),
    'utf8'
  );
  for (let i = 0; i < found.articles.length; i++) {
    const article = found.articles[i];
    // Series URLs are now static redirects to the category.
    assert(
      html.includes(encodeURI(found.url)) || html.includes(found.url),
      found.url
    );
    const reading = getContinueReading(entries, article.id);
    assert.equal(reading.previous?.id, found.articles[i - 1]?.id);
    assert.equal(reading.next?.id, found.articles[i + 1]?.id);
    const articleHtml = await readFile(
      path.join('dist', article.url, 'index.html'),
      'utf8'
    );
    assert(!articleHtml.includes(`href="/series/${group.slug}/"`), article.url);
  }
}
const preview = await startStaticPreview();
const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  for (const slug of [
    'ultra96',
    'zybo-board',
    'de2-115',
    'webos-ose',
    'librem-5-dev-kit',
    'tinyfpga-bx',
    'imx6sx-sabresd',
  ]) {
    const group = series.find((group) => group.slug === slug);
    assert(group);
    await page.goto(preview.origin + group.url);
    await page.waitForURL('**/categories/**');
    assert.equal(
      (await page.locator('.blog-article-list a').count()) +
        (await page.locator('main article.group').count()),
      group.articles.length
    );
    for (const width of [390, 1440]) {
      await page.setViewportSize({ width, height: 1000 });
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth + 1
        )
      );
    }
  }
  await page.goto(`${preview.origin}/series/`);
  await page.waitForURL('**/categories/');
  assert.equal(await page.locator('a[href^="/series/"]').count(), 0);
  await page.screenshot({
    path: 'agent-screenshots/recovered-legacy-series.png',
    fullPage: true,
  });
} finally {
  await browser.close();
  await preview.close();
}
console.log({
  originalCategoryGroups: registry.length,
  totalVisibleSeries: series.length,
  publicPosts: pubs.length,
});
