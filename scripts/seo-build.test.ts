import { describe, expect, it } from 'vitest';
import {
  contentImageCandidates,
  filterSitemap,
  isIndexable,
  metaContent,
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
