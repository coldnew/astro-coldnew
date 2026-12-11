import { expect, test } from 'vitest';
import { monthTotals, monthWeeks } from './bill-calendar';

test('Sunday-first weeks with blanks outside the month', () => {
  // 2026-12-01 is a Tuesday.
  const weeks = monthWeeks('2026-12');
  expect(weeks).toHaveLength(5);
  expect(weeks[0]).toEqual([
    null,
    null,
    '2026-12-01',
    '2026-12-02',
    '2026-12-03',
    '2026-12-04',
    '2026-12-05',
  ]);
  expect(weeks.at(-1)).toEqual([
    '2026-12-27',
    '2026-12-28',
    '2026-12-29',
    '2026-12-30',
    '2026-12-31',
    null,
    null,
  ]);
  // February 2026 starts on a Sunday and fills exactly four weeks.
  expect(monthWeeks('2026-02')).toHaveLength(4);
  expect(monthWeeks('2028-02').flat().filter(Boolean)).toHaveLength(29);
});

test('bills paid and open, income, per currency', () => {
  expect(
    monthTotals([
      { kind: 'expense', status: 'paid', amount: 100, currency: 'TWD' },
      { kind: 'expense', status: 'overdue', amount: 40, currency: 'TWD' },
      { kind: 'expense', status: 'skipped', amount: 999, currency: 'TWD' },
      { kind: 'transfer', status: 'upcoming', amount: 999, currency: 'TWD' },
      { kind: 'income', status: 'upcoming', amount: 500, currency: 'TWD' },
      { kind: 'expense', status: 'upcoming', amount: 7, currency: 'USD' },
    ])
  ).toEqual([
    { currency: 'TWD', bills: 140, paid: 100, open: 40, income: 500 },
    { currency: 'USD', bills: 7, paid: 0, open: 7, income: 0 },
  ]);
});
