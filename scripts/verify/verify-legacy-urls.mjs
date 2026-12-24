import assert from 'node:assert/strict';
import { access, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, firefox } from 'playwright';
import {
  articleCategories,
  tagSpellings,
  taxonomyPath,
  taxonomyTerms,
} from '../../src/lib/blog-taxonomy.mjs';
import { withoutServiceWorker } from '../lib/firefox-no-service-worker.mjs';
import { legacyBrowserCases } from '../lib/static-corpus.mjs';
import {
  legacyConfig,
  planLegacyRedirects,
  redirectFile,
} from '../publish/legacy-redirects.mjs';
import { createPublicationStore } from '../publish/publication-store.mjs';
import { startStaticPreview } from '../publish/static-preview.mjs';
import { pagesDir, publicationDir } from '../workspace/workspace-paths.mjs';

const publications = await createPublicationStore(publicationDir(), {
  notesRoot: pagesDir(),
}).active();
const plan = planLegacyRedirects(publications);
const cases = legacyBrowserCases(plan, publications, process.env.STATIC_CORPUS);
assert.deepEqual(
  JSON.parse(await readFile('dist/legacy-redirects.json', 'utf8')),
  plan
);
await access('dist/.nojekyll');
// macOS can resolve the wrong filename case; GitHub Pages cannot.
for (const entry of publications) {
  let directory = 'dist';
  for (const segment of redirectFile(entry.url).split('/')) {
    assert(
      (await readdir(directory)).some(
        (name) => name.normalize('NFC') === segment.normalize('NFC')
      ),
      `Case-sensitive output missing: ${entry.url}: ${segment}`
    );
    directory = path.join(directory, segment);
  }
}

const preview = await startStaticPreview();
let metadata = 0;
try {
  for (const entry of plan.redirects) {
    const response = await fetch(preview.origin + entry.from);
    assert.equal(response.status, 200, entry.from);
    const html = await response.text();
    assert(html.includes('http-equiv="refresh"'), entry.from);
    assert(html.includes('target.hash=location.hash'), entry.from);
    assert(html.includes('target.search=location.search'), entry.from);
  }
  const counts = { tags: new Map(), categories: new Map() };
  // Tags differing only in case share one page (see tagSpellings).
  const spelling = tagSpellings(
    publications.map((pub) => taxonomyTerms(pub.data.metadata.tags))
  );
  for (const pub of publications) {
    for (const [kind, terms] of [
      [
        'tags',
        [
          ...new Set(
            taxonomyTerms(pub.data.metadata.tags).map(
              (tag) => spelling.get(tag.toLowerCase()) ?? tag
            )
          ),
        ],
      ],
      ['categories', articleCategories(pub.data.metadata)],
    ]) {
      for (const term of terms)
        counts[kind].set(term, (counts[kind].get(term) ?? 0) + 1);
    }
  }
  for (const [kind, terms] of Object.entries(counts))
    for (const [term, count] of terms) {
      const response = await fetch(preview.origin + taxonomyPath(kind, term));
      assert.equal(response.status, 200, `${kind}: ${term}`);
      const html = await response.text();
      const articles = [...html.matchAll(/<article class="group">/g)];
      const ordered =
        /<ol[^>]*class="[^"]*blog-article-list[^"]*"[^>]*>([\s\S]*?)<\/ol>/.exec(
          html
        )?.[1] ?? '';
      const chapters = [...ordered.matchAll(/<li(?:\s|>)/g)].length;
      assert.equal(
        articles.length + chapters,
        count,
        `${kind} ${term}: filtered article count`
      );
    }
  for (const old of legacyConfig.posts) {
    const pub = publications.find((entry) => entry.pageId === old.pageId);
    if (!pub) continue;
    assert.deepEqual(
      taxonomyTerms(pub.data.metadata.tags),
      taxonomyTerms(old.tags),
      pub.url
    );
    assert.deepEqual(
      taxonomyTerms(pub.data.metadata.category),
      taxonomyTerms(old.categories),
      pub.url
    );
    for (const alias of [
      `/${old.abbrlink}/`,
      ...old.aliases.map((value) => `/${value.replace(/^\/+/, '')}`),
    ]) {
      assert.equal((await fetch(preview.origin + alias)).status, 200, alias);
      await access(path.join('dist', redirectFile(alias)));
    }
    metadata++;
  }
  const browsers = (process.env.TEST_BROWSER ?? 'chromium,firefox').split(',');
  for (const [name, engine] of [
    ['chromium', chromium],
    ['firefox', firefox],
  ].filter(([name]) => browsers.includes(name))) {
    const browser = withoutServiceWorker(await engine.launch());
    try {
      const page = await browser.newPage();
      for (const alias of cases.aliases) {
        const target = plan.redirects.find(
          (entry) => redirectFile(entry.from) === redirectFile(alias)
        )?.to;
        assert(target, `Missing alias: ${alias}`);
        await page.goto(`${preview.origin}${alias}?from=legacy#section`);
        await page.waitForFunction(
          (expected) =>
            decodeURIComponent(location.pathname).replace(/\/$/, '') ===
            decodeURIComponent(expected).replace(/\/$/, ''),
          target
        );
        assert.equal(new URL(page.url()).hash, '#section');
        assert.equal(new URL(page.url()).search, '?from=legacy');
      }
      for (const url of cases.taxonomy) {
        const response = await page.goto(preview.origin + url);
        // Firefox can report no response while the previous alias page's
        // location.replace() settles; ask for the status directly then.
        const status =
          response?.status() ??
          (await page.request.get(preview.origin + url)).status();
        assert.equal(status, 200, `Missing taxonomy: ${url}`);
        for (const width of [390, 1440]) {
          await page.setViewportSize({ width, height: 1000 });
          assert(
            await page.evaluate(
              () => document.documentElement.scrollWidth <= innerWidth + 1
            ),
            `${name} overflow ${url}`
          );
        }
        const links = await page
          .locator('main a[href^="/tags/"],main a[href^="/categories/"]')
          .evaluateAll((links) =>
            links.map((link) => link.getAttribute('href'))
          );
        for (const link of links)
          assert.equal(
            (await page.request.get(preview.origin + link)).status(),
            200,
            link
          );
      }
      if (cases.requireAmbiguousTag) {
        await page.goto(`${preview.origin}/tags/c/`);
        assert(
          (await page.locator('main a[href="/tags/c++/"]').count()) > 0,
          'Ambiguous Hexo tag must remain discoverable'
        );
      }
      console.log(
        `${name}: exact legacy redirects preserve query/hash; tags/categories links and RWD passed`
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
    corpus: process.env.STATIC_CORPUS || 'full',
    unavailableLegacyPosts: legacyConfig.posts.length - metadata,
    redirects: plan.redirects.length,
    legacyMetadata: metadata,
    tags: countsSize('tags'),
    categories: countsSize('categories'),
    ambiguities: plan.ambiguities,
  })
);
function countsSize(kind) {
  return new Set(
    publications.flatMap((pub) =>
      kind === 'tags'
        ? taxonomyTerms(pub.data.metadata.tags)
        : articleCategories(pub.data.metadata)
    )
  ).size;
}
