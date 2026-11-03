import { expect, test } from 'vitest';
import { pagePosition, positionBetween } from './page-position.mjs';

test('positions support repeated insertions at either end and in tiny gaps', () => {
  let lower = pagePosition({ id: 'a' }),
    upper = pagePosition({ id: 'b' });
  for (let i = 0; i < 100; i++) {
    const middle = positionBetween(lower, upper);
    expect(middle > lower && middle < upper).toBe(true);
    if (i % 2) lower = middle;
    else upper = middle;
  }
  expect(positionBetween(undefined, lower) < lower).toBe(true);
  expect(positionBetween(upper, undefined) > upper).toBe(true);
  expect(() => positionBetween('8', '8')).toThrow();
});
