import { mkdtemp, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  contentImageCandidates,
  filterSitemap,
  finalizeSitemap,
  isIndexable,
  metaContent,
  rewriteImages,
  stripRendererImagePreloads,
  titleCardSvg,
  wrapTitle,
} from './seo-build.mjs';

describe('seo build helpers', () => {
  it('reads meta tags regardless of attribute order', () => {
    const html =
      '<meta content="A &amp; B" property="og:title"><meta name="description" content="d">';
    expect(metaContent(html, 'og:title')).toBe('A & B');
    expect(metaContent(html, 'description')).toBe('d');
    expect(metaContent(html, 'missing')).toBeUndefined();
  });

  it('treats noindex and meta refresh pages as not indexable', () => {
    expect(isIndexable('<meta name="robots" content="noindex">')).toBe(false);
    expect(isIndexable('<meta content="0;url=/x/" http-equiv="refresh">')).toBe(
      false
    );
    expect(isIndexable('<meta name="robots" content="index">')).toBe(true);
  });

  it('picks local article images and skips decorative ones', () => {
    const html = `<header><img src="/logo.png"></header><article>
      <img class="x-post-card-avatar" src="/a.webp">
      <img src="https://example.com/remote.png">
      <img src="/small.png" width="24">
      <img class="note-diagram-light" src="/blog/_assets/d.png">
      <img class="note-diagram-dark" src="/blog/_assets/d-dark.png">
    </article>`;
    expect(contentImageCandidates(html)).toEqual(['/blog/_assets/d.png']);
  });

  it('wraps CJK titles and truncates with an ellipsis', () => {
    expect(wrapTitle('短標題', 10, 2)).toEqual(['短標題']);
    const lines = wrapTitle('一'.repeat(40), 10, 2);
    expect(lines).toHaveLength(2);
    expect(lines[1].endsWith('…')).toBe(true);
    expect(wrapTitle('Hello world from Astro', 4, 4)).toEqual([
      'Hello',
      'world',
      'from',
      'Astro',
    ]);
  });

  it('escapes titles in the card SVG', () => {
    expect(titleCardSvg({ title: 'a < b & c' })).toContain('a &lt; b &amp; c');
  });

  it('removes non-indexable URLs and adds lastmod', () => {
    const xml =
      '<urlset><url><loc>https://x/a/</loc></url><url><loc>https://x/old/</loc></url><url><loc>https://x/b/</loc></url></urlset>';
    const pages = new Map([
      [
        'https://x/a/',
        { indexable: true, lastmod: '2026-12-10T00:00:00.000Z' },
      ],
      ['https://x/old/', { indexable: false }],
    ]);
    const result = filterSitemap(xml, (loc: string) => pages.get(loc));
    expect(result.removed).toBe(1);
    expect(result.xml).toBe(
      '<urlset><url><loc>https://x/a/</loc><lastmod>2026-12-10T00:00:00.000Z</lastmod></url><url><loc>https://x/b/</loc></url></urlset>'
    );
  });
});

describe('seo build tag parsing', () => {
  it('keeps reading a meta tag past a > inside a quoted value', () => {
    const html =
      '<meta content="irc <-> gitter 機器人" name="description"><meta content="t" property="og:title">';
    expect(metaContent(html, 'description')).toBe('irc <-> gitter 機器人');
    expect(metaContent(html, 'og:title')).toBe('t');
  });
});

describe('image hints', () => {
  const sizes = new Map([
    ['/a.png', { width: 800, height: 600 }],
    ['/b.png', { width: 10, height: 20 }],
    ['/中文.png', { width: 30, height: 40 }],
  ]);

  it('sizes local images, prioritizes the first article image and lazy-loads the rest', () => {
    const html = `<header><img src="/b.png" alt="logo"></header><article>
<img class="x-avatar" src="/b.png" width="24" height="24">
<img src="/a.png" alt="first" loading="lazy">
<img src="/%E4%B8%AD%E6%96%87.png" alt="second"/>
<img src="https://example.com/r.png">
</article>`;
    expect(
      rewriteImages(html, sizes)
    ).toBe(`<header><img src="/b.png" alt="logo" width="10" height="20" loading="lazy" decoding="async"></header><article>
<img class="x-avatar" src="/b.png" width="24" height="24" loading="lazy" decoding="async">
<img src="/a.png" alt="first" width="800" height="600" fetchpriority="high">
<img src="/%E4%B8%AD%E6%96%87.png" alt="second" width="30" height="40" loading="lazy" decoding="async"/>
<img src="https://example.com/r.png" loading="lazy" decoding="async">
</article>`);
  });

  it('drops renderer image preloads in the body and keeps authored head links', () => {
    const html =
      '<html><head><link rel="preload" as="image" href="/hero.png"><link rel="stylesheet" href="/a.css"></head><body><div><link rel="preload" as="image" href="/a.png"/><link href="/b.png" rel="preload" as="image"/><link rel="preload" as="font" href="/f.woff"><img src="/a.png"></div></body></html>';
    expect(stripRendererImagePreloads(html)).toBe(
      '<html><head><link rel="preload" as="image" href="/hero.png"><link rel="stylesheet" href="/a.css"></head><body><div><link rel="preload" as="font" href="/f.woff"><img src="/a.png"></div></body></html>'
    );
  });

  it('leaves existing sizes and loading choices alone', () => {
    const html =
      '<article><img src="/a.png" width="100"><img src="/a.png" loading="eager"></article>';
    expect(rewriteImages(html, sizes)).toBe(
      '<article><img src="/a.png" width="100" fetchpriority="high"><img src="/a.png" loading="eager" width="800" height="600"></article>'
    );
  });

  it('serves the sitemap index at /sitemap.xml too', async () => {
    const dist = await mkdtemp(join(tmpdir(), 'seo-sitemap-'));
    const index =
      '<sitemapindex><sitemap><loc>https://a.test/sitemap-0.xml</loc></sitemap></sitemapindex>';
    await writeFile(join(dist, 'sitemap-index.xml'), index);
    await writeFile(join(dist, 'sitemap-0.xml'), '<urlset></urlset>');
    await finalizeSitemap(dist);
    expect(await readFile(join(dist, 'sitemap.xml'), 'utf8')).toBe(index);
    // No index (sitemap disabled): nothing to mirror, no error.
    const empty = await mkdtemp(join(tmpdir(), 'seo-sitemap-'));
    await expect(finalizeSitemap(empty)).resolves.toEqual({ removed: 0 });
  });
});
