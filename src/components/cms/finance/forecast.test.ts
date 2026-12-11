import { expect, test } from 'vitest';
import type { Account } from './finance-types';
import { forecastBalances } from './forecast';
import type { Occurrence } from './schedules';

const account = (
  id: string,
  balance: number,
  extra: Partial<Account> = {}
): Account => ({
  id,
  name: id,
  currency: 'TWD',
  opening: 0,
  type: 'bank',
  archived: 0,
  sort: 0,
  balance,
  uncleared: 0,
  ...extra,
});
const due = (
  date: string,
  kind: Occurrence['kind'],
  accountId: string,
  amount: number,
  extra: Partial<Occurrence> = {}
): Occurrence => ({
  scheduleId: `${kind}-${date}`,
  date,
  status: 'upcoming',
  kind,
  payee: '',
  category: '',
  accountId,
  toAccountId: null,
  amount,
  currency: 'TWD',
  autoPost: 0,
  ...extra,
});

test('applies bills and income on their dates and finds the low point', () => {
  const result = forecastBalances(
    [account('bank', 10_000)],
    [
      due('2026-12-15', 'expense', 'bank', 30_000),
      due('2026-12-20', 'income', 'bank', 50_000),
    ],
    { from: '2026-12-11', days: 30 }
  );
  const [twd] = result.currencies;
  expect(twd.points).toHaveLength(31);
  expect(twd.start).toBe(10_000);
  expect(twd.end).toBe(30_000);
  expect(twd.low).toEqual({ date: '2026-12-15', balance: -20_000 });
  expect(result.shortfalls.map((item) => item.id)).toEqual(['bank']);
  expect(result.counted).toBe(2);
});

test('overdue items count today; later ones and archived accounts do not', () => {
  const result = forecastBalances(
    [account('bank', 1_000), account('old', 500, { archived: 1 })],
    [
      due('2026-12-01', 'expense', 'bank', 100, { status: 'overdue' }),
      due('2027-03-01', 'expense', 'bank', 100),
      due('2026-12-12', 'expense', 'old', 100),
    ],
    { from: '2026-12-11', days: 30 }
  );
  expect(result.currencies[0].points[0]).toEqual({
    date: '2026-12-11',
    balance: 900,
  });
  expect(result.currencies[0].end).toBe(900);
  expect(result.counted).toBe(1);
});

test('transfers move between accounts and leave across currencies', () => {
  const result = forecastBalances(
    [
      account('bank', 10_000),
      account('card', -3_000, { type: 'credit' }),
      account('usd', 0, { currency: 'USD' }),
    ],
    [
      due('2026-12-12', 'transfer', 'bank', 3_000, { toAccountId: 'card' }),
      due('2026-12-13', 'transfer', 'bank', 2_000, { toAccountId: 'usd' }),
    ],
    { from: '2026-12-11', days: 5 }
  );
  const end = Object.fromEntries(result.accounts.map((a) => [a.id, a.end]));
  expect(end).toEqual({ bank: 5_000, card: 0, usd: 0 });
  // A payment into a card leaves the TWD total unchanged.
  expect(
    result.currencies.find((c) => c.currency === 'TWD')?.points[1]
  ).toEqual({ date: '2026-12-12', balance: 7_000 });
  expect(result.shortfalls).toEqual([]);
});

test('an account already negative is not a new shortfall unless it falls further', () => {
  const result = forecastBalances(
    [account('bank', -100)],
    [due('2026-12-20', 'income', 'bank', 1_000)],
    { from: '2026-12-11', days: 30 }
  );
  expect(result.shortfalls).toEqual([]);
});
