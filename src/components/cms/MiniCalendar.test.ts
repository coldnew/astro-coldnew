import { expect, test } from 'vitest';
import { monthGrid, shiftMonth } from './MiniCalendar';

test('month grids start on Sunday and fill whole weeks', () => {
  const grid = monthGrid('2026-11');
  expect(grid.length % 7).toBe(0);
  expect(grid[0]).toBe('2026-11-01'); // 1 Nov 2026 is a Sunday
  expect(grid.filter(Boolean)).toHaveLength(30);
  const feb = monthGrid('2028-02');
  expect(feb.filter(Boolean).at(-1)).toBe('2028-02-29');
  expect(feb.indexOf('2028-02-01')).toBe(2); // Tuesday
});

test('months shift across years', () => {
  expect(shiftMonth('2026-12', 1)).toBe('2027-01');
  expect(shiftMonth('2026-01', -1)).toBe('2025-12');
});

test('month grids can start on Monday', () => {
  const grid = monthGrid('2026-11', 1);
  expect(grid.indexOf('2026-11-01')).toBe(6); // Sunday is last
  expect(grid.indexOf('2026-11-02')).toBe(7);
  expect(grid.length % 7).toBe(0);
  expect(monthGrid('2026-06', 1)[0]).toBe('2026-06-01'); // a Monday
});
