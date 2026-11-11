import { expect, test } from 'vitest';
import { localDay } from './local-day.mjs';

test('local day uses the local calendar date, not UTC', () => {
  expect(localDay(new Date(2026, 10, 12, 0, 30))).toBe('2026-11-12');
  expect(localDay(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
});
