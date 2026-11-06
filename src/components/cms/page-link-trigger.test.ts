import { expect, it } from 'vitest';
import { findLinkTrigger, opensLinkTrigger } from './page-link-trigger';

it('reads the query after the latest opener', () => {
  expect(findLinkTrigger('參考 [[Rust')).toEqual({ start: 3, query: 'Rust' });
  expect(findLinkTrigger('a [[x]] then [[ab')).toEqual({
    start: 13,
    query: 'ab',
  });
  expect(findLinkTrigger('用 【【筆記')).toEqual({ start: 2, query: '筆記' });
  expect(findLinkTrigger('[[done]]')).toBeNull();
  expect(findLinkTrigger('no opener')).toBeNull();
  expect(findLinkTrigger(`[[${'x'.repeat(81)}`)).toBeNull();
});

it('opens only right after typing the opener', () => {
  expect(opensLinkTrigger('text [[')).toBe(true);
  expect(opensLinkTrigger('text 【【')).toBe(true);
  expect(opensLinkTrigger('text [[a')).toBe(false);
  expect(opensLinkTrigger('[')).toBe(false);
});
