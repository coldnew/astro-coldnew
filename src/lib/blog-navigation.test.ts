import { expect, test } from 'vitest';
import {
  type BlogEntry,
  buildBlogNavigation,
  getContinueReading,
  getSeries,
} from './blog-navigation';

const post = (id: string, data: BlogEntry['data'] = {}): BlogEntry => ({
  id,
  data: { title: id, date: '2025-01-01', ...data },
});
test('navigation uses all public articles and deduplicates tags', () => {
  const entries = [
    post('a', { tags: ['clojure', 'clojurescript', 'clojure'] }),
    post('b', { tags: 'emacs; linux' }),
    post('private', { published: false, tags: ['secret'] }),
    post('deleted', { deletedAt: 'today', tags: ['secret'] }),
  ];
  const nav = buildBlogNavigation(entries);
  expect(nav.stats).toMatchObject({ posts: 2, tags: 4 });
  expect(nav.currentSeries).toBeUndefined();
});
test('series are explicit and ordered independently from dates and categories', () => {
  const entries = [
    post('last', { series: 'coding-agent-cpp', seriesOrder: 2 }),
    post('first', {
      series: 'coding-agent-cpp',
      seriesOrder: 1,
      date: '2026-01-01',
    }),
    post('category-only', { category: '使用 C++ 實現一個簡單的 Coding Agent' }),
    post('private', {
      series: 'coding-agent-cpp',
      seriesOrder: 0,
      published: false,
    }),
  ];
  expect(getSeries(entries)[0].articles.map((p) => p.id)).toEqual([
    'first',
    'last',
  ]);
  expect(buildBlogNavigation(entries, 'first').currentSeries?.slug).toBe(
    'coding-agent-cpp'
  );
  expect(
    buildBlogNavigation(entries, 'category-only').currentSeries
  ).toBeUndefined();
});
test('continue reading respects series boundaries and ranks distinct related posts', () => {
  const entries = [
    post('current', {
      tags: ['llm', 'opencode'],
      series: 'coding-agent-cpp',
      seriesOrder: 1,
    }),
    post('next', { tags: ['llm'], series: 'coding-agent-cpp', seriesOrder: 2 }),
    post('near', { tags: ['llm', 'opencode'] }),
    post('far', { tags: ['llm'] }),
    post('private', { tags: ['llm', 'opencode'], published: false }),
    post('other', { tags: ['emacs'] }),
  ];
  const result = getContinueReading(entries, 'current');
  expect(result.previous).toBeUndefined();
  expect(result.next?.id).toBe('next');
  expect(result.related.map((p) => p.id)).toEqual(['near', 'far']);
  expect(getContinueReading(entries, 'private').related).toEqual([]);
});

test('ordered groups link to categories and retain public chapter metadata', () => {
  const entries = [
    post('intro', { series: 'android-things', seriesOrder: 1 }),
    post('next', { series: 'android-things', seriesOrder: 2 }),
    post('draft', { series: 'android-things', published: false }),
  ];
  const group = getSeries(entries)[0];
  expect(group.category).toBe('Android Things 學習筆記 (Raspberry Pi 3)');
  expect(group.url).toContain('/categories/');
  expect(group.url).not.toContain('/series/');
  expect(group.articles).toHaveLength(2);
  expect(buildBlogNavigation(entries).stats.categories).toBe(1);
  expect(getContinueReading(entries, 'intro').next?.id).toBe('next');
});
