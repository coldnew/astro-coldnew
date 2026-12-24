import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import { blogCalendarDate } from '../../src/lib/blog-date.ts';
import { createContentStore } from '../content/content-store.mjs';
import {
  createPublicationStore,
  publishedAssetPath,
} from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';
import { pagesDir, publicationDir } from '../workspace/workspace-paths.mjs';
import { isBulkPublishable } from './publish-blog.mjs';

const pages = await createContentStore(pagesDir()).list();
const blog = pages.filter(isBulkPublishable);
const pub = createPublicationStore(publicationDir(), { notesRoot: pagesDir() });
const active = await pub.active();
assert.deepEqual(
  new Set(active.map((entry) => entry.pageId)),
  new Set(blog.map((page) => page.id))
);
const audit = JSON.parse(
  await readFile('docs/migrations/blog-publication.json', 'utf8')
);
const publishedDates = new Map(
  JSON.parse(
    await readFile('docs/migrations/legacy-published-dates.json', 'utf8')
  ).entries.map((entry) => [entry.pageId, entry])
);
const canonical = (value) =>
  value == null ? null : new Date(value).toISOString();
const assets = new Set();
for (const entry of active) {
  const note = blog.find((page) => page.id === entry.pageId);
  assert.equal(note.frontmatter.published, true);
  assert.equal((await pub.status(note)).changed, false, note.path);
  assert.equal(entry.data.markdown, note.markdown);
  assert.equal(canonical(entry.data.metadata.date), canonical(note.date));
  assert.equal(
    canonical(entry.data.metadata.updatedDate ?? entry.data.metadata.updated),
    canonical(note.updatedDate)
  );
  const original = audit.entries.find(
    (item) => item.pageId === entry.pageId
  )?.provenance;
  if (original) {
    assert.equal(canonical(note.date), canonical(original.date));
    if (!original.fallback)
      assert.equal(
        canonical(note.updatedDate),
        publishedDates.get(entry.pageId)?.modified ?? original.updated
      );
  }
  const html = await readFile(
    path.join('dist', decodeURIComponent(entry.url), 'index.html'),
    'utf8'
  );
  assert(html.includes('datePublished'), entry.url);
  const displayed = [
    ...html.matchAll(/<time[^>]*datetime="([^"]+)"[^>]*>([\s\S]*?)<\/time>/g),
  ].map((match) => match[2].replace(/<[^>]*>/g, '').trim());
  assert.equal(
    displayed[0],
    blogCalendarDate(note.date),
    `Visible published date: ${entry.url}`
  );
  const legacy = publishedDates.get(entry.pageId);
  if (legacy) {
    const visibleUpdated =
      legacy.modified > legacy.published ? displayed[1] : displayed[0];
    assert.equal(
      visibleUpdated,
      legacy.visible,
      `Visible legacy updated date: ${entry.url}`
    );
  }

  assert(
    html.includes(canonical(note.date)),
    `Published date missing in HTML: ${entry.url}`
  );
  if (note.updatedDate && new Date(note.updatedDate) > new Date(note.date))
    assert(
      html.includes(canonical(note.updatedDate)),
      `Modified date missing: ${entry.url}`
    );
  for (const asset of entry.data.assets) assets.add(publishedAssetPath(asset));
}
for (const asset of assets) await access(path.join('dist/blog', asset));
const preview = await startStaticPreview();
try {
  for (const [name, engine] of [
    ['chromium', chromium],
    ['firefox', firefox],
  ]) {
    const browser = await engine.launch();
    try {
      const page = await browser.newPage();
      for (const title of [
        'android-things-學習筆記-gpio-的輸出控制.mdx',
        'ultra96-開發紀錄-硬體認識.mdx',
        '使用-newlisp-建立-gtk-介面.mdx',
      ]) {
        const entry = active.find((entry) => entry.sourcePath.endsWith(title));
        if (!entry) continue;
        const response = await page.goto(preview.origin + entry.url);
        assert.equal(response.status(), 200);
        assert((await page.locator('time').count()) >= 1);
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1
            ),
            `${name}: overflow ${entry.url}`
          );
        }
      }
      for (const url of ['/blog/e71fca4a/', '/tags/c/c++/']) {
        assert.equal(
          (await page.goto(preview.origin + url)).status(),
          200,
          url
        );
        if (url.includes('e71fca4a'))
          await page.waitForFunction(
            () =>
              decodeURIComponent(location.pathname).replace(/\/$/, '') ===
              '/blog/project-euler-練習'
          );
      }
      console.log(
        `${name}: dates, historical redirect, slash tag and mobile/desktop passed`
      );
    } finally {
      await browser.close();
    }
  }
} finally {
  await preview.close();
}
console.log(
  JSON.stringify({
    publications: active.length,
    historicalDates: audit.historicalSources,
    assets: assets.size,
    personalNotesPublished: 0,
  })
);
