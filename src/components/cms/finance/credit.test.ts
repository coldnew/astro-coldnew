import { expect, test } from 'vitest';
import { creditUsage } from './credit';

test('available credit and usage from a card balance', () => {
  expect(
    creditUsage({ type: 'credit', balance: -750_000, creditLimit: 3_000_000 })
  ).toEqual({
    limit: 3_000_000,
    used: 750_000,
    available: 2_250_000,
    percent: 25,
  });
  // Overpaid card: nothing used.
  expect(
    creditUsage({ type: 'credit', balance: 10_000, creditLimit: 100_000 })
  ).toMatchObject({ used: 0, available: 100_000, percent: 0 });
  // Over the limit.
  expect(
    creditUsage({ type: 'credit', balance: -120_000, creditLimit: 100_000 })
  ).toMatchObject({ available: -20_000, percent: 120 });
});

test('only credit cards with a limit', () => {
  expect(
    creditUsage({ type: 'credit', balance: -1, creditLimit: 0 })
  ).toBeNull();
  expect(creditUsage({ type: 'credit', balance: -1 })).toBeNull();
  expect(
    creditUsage({ type: 'bank', balance: -1, creditLimit: 100 })
  ).toBeNull();
});
