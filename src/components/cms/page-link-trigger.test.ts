import { expect, it } from 'vitest';
import { findLinkTrigger, opensLinkTrigger } from './page-link-trigger';

it('reads the query after the latest opener', () => {
  expect(findLinkTrigger('參考 [[Rust')).toEqual({
    start: 3,
    query: 'Rust',
    opener: 'link',
  });
  expect(findLinkTrigger('a [[x]] then [[ab')).toMatchObject({
    start: 13,
    query: 'ab',
  });
  expect(findLinkTrigger('用 【【筆記')).toMatchObject({
    start: 2,
    query: '筆記',
  });
  expect(findLinkTrigger('[[done]]')).toBeNull();
  expect(findLinkTrigger('no opener')).toBeNull();
  expect(findLinkTrigger(`[[${'x'.repeat(81)}`)).toBeNull();
});

it('@ mentions start a word, never inside e-mail addresses', () => {
  expect(findLinkTrigger('會議 @明天')).toEqual({
    start: 3,
    query: '明天',
    opener: 'mention',
  });
  expect(findLinkTrigger('@')).toMatchObject({ start: 0, query: '' });
  expect(findLinkTrigger('寄給，＠王')).toMatchObject({
    opener: 'mention',
    query: '王',
  });
  expect(findLinkTrigger('next monday @next mon')).toMatchObject({
    query: 'next mon',
  });
  expect(findLinkTrigger('mail me@example.com')).toBeNull();
  expect(findLinkTrigger('會議@明天')).toBeNull();
  expect(findLinkTrigger('@a  b')).toBeNull();
  expect(findLinkTrigger(`@${'x'.repeat(41)}`)).toBeNull();
  // The later opener wins.
  expect(findLinkTrigger('[[a @b')).toMatchObject({
    opener: 'mention',
    query: 'b',
  });
});

it('opens only right after typing the opener', () => {
  expect(opensLinkTrigger('text [[')).toBe(true);
  expect(opensLinkTrigger('text 【【')).toBe(true);
  expect(opensLinkTrigger('text @')).toBe(true);
  expect(opensLinkTrigger('a@')).toBe(false);
  expect(opensLinkTrigger('text [[a')).toBe(false);
  expect(opensLinkTrigger('[')).toBe(false);
});
