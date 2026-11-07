import { expect, test } from 'vitest';
import { findMatches } from './FindBar';

test('matches are case-insensitive, literal and non-overlapping', () => {
  expect(findMatches('Rust rust RUST', 'rust')).toEqual([
    [0, 4],
    [5, 9],
    [10, 14],
  ]);
  expect(findMatches('a.b axb (c)', '.')).toEqual([[1, 2]]);
  expect(findMatches('(c) [d]', '(c)')).toEqual([[0, 3]]);
  expect(findMatches('筆記筆記', '筆記')).toEqual([
    [0, 2],
    [2, 4],
  ]);
  expect(findMatches('aaa', 'aa')).toEqual([[0, 2]]);
  expect(findMatches('anything', '')).toEqual([]);
});
