import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  categoryTerms,
  legacySlug,
  tagSpellings,
  taxonomyPath,
  taxonomyTerms,
} from '../../src/lib/blog-taxonomy.mjs';
import {
  planLegacyRedirects,
  redirectFile,
  redirectHtml,
  writeLegacyRedirects,
} from './legacy-redirects.mjs';

const config = {
  posts: [
    {
      pageId: 'public',
      abbrlink: 'a123',
      aliases: ['old/post.html', 'pratice/example/index.html'],
    },
  ],
  categoryMap: { 硬體研究: 'hardware' },
  tagMap: {},
  defaultCategory: 'uncategorized',
};
const post = {
  pageId: 'public',
  url: '/blog/新文章/',
  data: {
    metadata: {
      tags: ['c', 'c++', 'raspberry pi'],
      category: '硬體研究',
      alias: ['/another/'],
    },
  },
};
describe('exact legacy URLs', () => {
  it('keeps short URLs, root aliases and exact html files scoped to public snapshots', () => {
    const plan = planLegacyRedirects([post], config);
    expect(plan.redirects).toContainEqual({
      from: '/old/post.html',
      to: '/blog/新文章/',
      file: 'old/post.html',
      kind: 'article',
    });
    expect(plan.redirects.map((entry) => entry.from)).toEqual(
      expect.arrayContaining([
        '/a123/',
        '/pratice/example/index.html',
        '/categories/hardware/',
        '/tags/raspberry-pi/',
      ])
    );
    expect(plan.ambiguities).toEqual([
      { from: '/tags/c/', to: '/tags/c++/', existing: '/tags/c/' },
    ]);
    expect(planLegacyRedirects([], config).redirects).toEqual([]);
  });
  it('rejects path escapes and conflicting aliases instead of overwriting public content', () => {
    for (const url of [
      '//host/path',
      '/../x',
      '/%2e%2e/x',
      '/.git/config',
      '/%5cfoo',
      '/%00foo',
      '/',
    ])
      expect(() => redirectFile(url)).toThrow();
    expect(() =>
      planLegacyRedirects(
        [post, { ...post, pageId: 'other', url: '/blog/other/' }],
        config
      )
    ).toThrow('Conflicting alias');
    expect(redirectHtml('/blog/新文章/')).toContain(
      'target.hash=location.hash'
    );
    expect(redirectHtml('/blog/新文章/')).toContain(
      'target.search=location.search'
    );
  });
  it('writes actual html files without requiring rewrites or replacing existing pages', async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), 'legacy-urls-'));
    try {
      await writeLegacyRedirects(root, { publications: [post], config });
      expect(
        await readFile(path.join(root, 'old/post.html'), 'utf8')
      ).toContain('http-equiv="refresh"');
      await mkdir(path.join(root, 'blog/新文章'), { recursive: true });
      await writeFile(path.join(root, 'blog/新文章/index.html'), 'canonical');
      await writeLegacyRedirects(root, { publications: [post], config });
      expect(
        await readFile(path.join(root, 'blog/新文章/index.html'), 'utf8')
      ).toBe('canonical');
      await writeFile(
        path.join(root, 'old/post.html'),
        'unrelated existing file'
      );
      await expect(
        writeLegacyRedirects(root, { publications: [post], config })
      ).rejects.toThrow('Existing output conflict');
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});
describe('blog taxonomy', () => {
  it('gives tags that differ only in case one spelling, keeping the served one', () => {
    const spelling = tagSpellings([['ios', 'Linux'], ['iOS'], ['linux']]);
    expect(spelling.get('ios')).toBe('iOS');
    expect(spelling.get('linux')).toBe('Linux');
    expect(tagSpellings([['emacs']]).get('emacs')).toBe('emacs');
  });
  it('normalizes and deduplicates terms, handles absent categories and special characters', () => {
    expect(taxonomyTerms([' linux ', 'linux', ''])).toEqual(['linux']);
    expect(categoryTerms(undefined)).toEqual([]);
    expect(categoryTerms(['硬體', 'Linux'])).toEqual(['硬體', 'Linux']);
    expect(taxonomyPath('tags', 'c/c++')).toBe('/tags/c/c++/');
    expect(taxonomyPath('categories', '研究/筆記')).toBe(
      '/categories/%E7%A0%94%E7%A9%B6/%E7%AD%86%E8%A8%98/'
    );
    expect(legacySlug('Android Things 學習筆記 (Raspberry Pi 3)')).toBe(
      'Android-Things-學習筆記-Raspberry-Pi-3'
    );
    expect(legacySlug('c++')).toBe('c');
  });
});
