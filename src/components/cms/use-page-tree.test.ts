import { describe, expect, it } from 'vitest';
import type { PostSummary } from './post-values';
import { filterPages } from './use-page-tree';

const page = (id: string, values: Partial<PostSummary> = {}): PostSummary => ({
  workspaceId: 'personal',
  path: `workspace/personal/${id}.mdx`,
  id,
  title: id,
  description: '',
  date: null,
  updatedDate: null,
  published: false,
  tags: [],
  category: [],
  parentId: '',
  order: 0,
  markdown: '',
  deletedAt: '',
  revision: '1',
  modifiedAt: '',
  previewUrl: '',
  ...values,
});

const ids = (pages: PostSummary[]) => pages.map((item) => item.id);

describe('filterPages', () => {
  const pages = [
    page('draft'),
    page('public', { published: true }),
    page('starred', { favorite: true }),
    page('trashed', { deletedAt: '2026-11-01T00:00:00.000Z' }),
    page('trashed-public', {
      deletedAt: '2026-11-02T00:00:00.000Z',
      published: true,
      favorite: true,
    }),
  ];

  it('lists every page outside the trash by default, in the given order', () => {
    expect(ids(filterPages(pages, '', 'all', 'manual'))).toEqual([
      'draft',
      'public',
      'starred',
    ]);
  });

  it('lists only trashed pages for the trash filter', () => {
    expect(ids(filterPages(pages, '', 'trash', 'manual'))).toEqual([
      'trashed',
      'trashed-public',
    ]);
  });

  it('filters favorites, published pages and drafts, never from the trash', () => {
    expect(ids(filterPages(pages, '', 'favorites', 'manual'))).toEqual([
      'starred',
    ]);
    expect(ids(filterPages(pages, '', 'published', 'manual'))).toEqual([
      'public',
    ]);
    expect(ids(filterPages(pages, '', 'drafts', 'manual'))).toEqual([
      'draft',
      'starred',
    ]);
  });

  it('searches title, path, description, server text matches, tags and categories without case', () => {
    const searched = [
      page('a', { title: 'Alpha NEEDLE' }),
      page('needle-in-path'),
      page('c', { description: 'a needle here' }),
      page('d'),
      page('e', { tags: ['x', 'needle'] }),
      page('f', { category: 'needle; other' }),
      page('g', { title: 'nothing' }),
    ];
    // Page text is matched on the server; 'd' is its answer.
    expect(
      ids(filterPages(searched, '  NeEdLe ', 'all', 'manual', new Set(['d'])))
    ).toEqual(['a', 'needle-in-path', 'c', 'd', 'e', 'f']);
  });

  it('treats a blank search as no search', () => {
    expect(filterPages(pages, '   ', 'all', 'manual')).toHaveLength(3);
  });

  it('combines the search with the filter', () => {
    expect(ids(filterPages(pages, 'trashed', 'all', 'manual'))).toEqual([]);
    expect(ids(filterPages(pages, 'public', 'trash', 'manual'))).toEqual([
      'trashed-public',
    ]);
  });

  it('sorts by title, newest date or newest update', () => {
    const dated = [
      page('b', {
        title: 'Banana',
        date: '2026-01-01',
        updatedDate: '2026-03-01',
      }),
      page('c', { title: 'Cherry', date: '2026-02-01', updatedDate: null }),
      page('a', {
        title: 'Apple',
        date: '2025-12-01',
        updatedDate: '2026-04-01',
      }),
    ];
    expect(ids(filterPages(dated, '', 'all', 'manual'))).toEqual([
      'b',
      'c',
      'a',
    ]);
    expect(ids(filterPages(dated, '', 'all', 'title'))).toEqual([
      'a',
      'b',
      'c',
    ]);
    expect(ids(filterPages(dated, '', 'all', 'date'))).toEqual(['c', 'b', 'a']);
    // A published page goes by the date the public blog shows.
    expect(
      ids(
        filterPages(dated, '', 'all', 'date', undefined, {
          a: '2027-01-01T00:00:00.000Z',
        })
      )
    ).toEqual(['a', 'c', 'b']);
    expect(ids(filterPages(dated, '', 'all', 'updated'))).toEqual([
      'a',
      'b',
      'c',
    ]);
  });

  it('returns a new array and leaves the input untouched', () => {
    const input = [page('b', { title: 'B' }), page('a', { title: 'A' })];
    const result = filterPages(input, '', 'all', 'title');
    expect(result).not.toBe(input);
    expect(ids(input)).toEqual(['b', 'a']);
  });
});
