import { describe, expect, it } from 'vitest';
import { seriesPlace, withSeries } from './series.mjs';

const page = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  path: `${id}.mdx`,
  title: id,
  parentId: '',
  order: 0,
  ...extra,
});

describe('series pages', () => {
  const pages = [
    page('zybo', { frontmatter: { seriesSlug: 'zybo-board' }, title: 'Zybo' }),
    page('b', { parentId: 'zybo', order: 2 }),
    page('a', { parentId: 'zybo', order: 1 }),
    page('gone', { parentId: 'zybo', order: 0, deletedAt: '2026-01-01' }),
    page('new', { parentId: 'fresh', order: 1 }),
    page('fresh', {
      frontmatter: { seriesSlug: 'my-series' },
      title: '新系列',
    }),
    page('plain', { parentId: 'b' }),
  ];

  it('numbers chapters by their place in the tree, skipping the trash', () => {
    expect(seriesPlace(pages, pages[2])).toMatchObject({
      series: 'zybo-board',
      seriesOrder: 1,
      category: 'zybo board 開發記錄',
    });
    expect(seriesPlace(pages, pages[1])?.seriesOrder).toBe(2);
  });

  it('uses the page title as a new series category, and ignores other parents', () => {
    expect(seriesPlace(pages, pages[4])).toMatchObject({
      series: 'my-series',
      category: '新系列',
    });
    expect(seriesPlace(pages, pages[6])).toBeNull();
    expect(seriesPlace(pages, pages[0])).toBeNull();
  });

  it('overrides series fields but keeps an existing category', () => {
    const place = seriesPlace(pages, pages[4]);
    expect(withSeries(place, { tags: ['x'], seriesOrder: 9 })).toEqual({
      tags: ['x'],
      series: 'my-series',
      seriesOrder: 1,
      category: '新系列',
    });
    expect(withSeries(place, {}, { category: '舊分類' }).category).toBe(
      undefined
    );
    expect(withSeries(null, { a: 1 })).toEqual({ a: 1 });
  });
});
