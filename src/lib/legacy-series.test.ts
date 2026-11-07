import { expect, test } from 'vitest';
import legacy from '../data/legacy-blog.json';
import registry from '../data/legacy-series.json';
import {
  type BlogEntry,
  getContinueReading,
  getSeries,
} from './blog-navigation';

test('every original Org category has an explicit registered series', () => {
  const categories = new Set(legacy.posts.flatMap((post) => post.categories));
  expect(new Set(registry.map((group) => group.category))).toEqual(categories);
  expect(new Set(registry.map((group) => group.slug)).size).toBe(
    registry.length
  );
  const entries: BlogEntry[] = registry.map((group) => ({
    id: group.sources[0].pageId,
    data: { published: true, series: group.slug },
  }));
  expect(getSeries(entries).length).toBe(categories.size);
});
test('recovered series preserve order and skip draft or private chapters', () => {
  const slug = 'ultra96';
  const entries: BlogEntry[] = [
    { id: 'second', data: { series: slug, seriesOrder: 2 } },
    { id: 'first', data: { series: slug, seriesOrder: 1 } },
    { id: 'draft', data: { series: slug, seriesOrder: 0, published: false } },
    {
      id: 'explicit-draft',
      data: { series: slug, seriesOrder: 0, draft: true },
    },
  ];
  expect(getSeries(entries)[0].articles.map((article) => article.id)).toEqual([
    'first',
    'second',
  ]);
  expect(getContinueReading(entries, 'first').next?.id).toBe('second');
  expect(getContinueReading(entries, 'second').previous?.id).toBe('first');
});
