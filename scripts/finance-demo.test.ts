import { expect, it } from 'vitest';
import { daysBefore, demoId, demoPrices } from './finance-demo.mjs';

it('makes repeatable IDs and prices for the demo ledger', () => {
  expect(demoId('account:bank')).toBe(demoId('account:bank'));
  expect(demoId('account:bank')).not.toBe(demoId('account:card'));
  expect(demoId('x')).toMatch(
    /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-8[a-f0-9]{3}-[a-f0-9]{12}$/
  );
  expect(daysBefore('2026-03-01', 1)).toBe('2026-02-28');
  const options = {
    symbol: 'VT',
    start: 100,
    drift: 0.1,
    from: '2026-01-01',
    on: '2026-12-23',
  };
  const rows = demoPrices(options);
  expect(demoPrices(options)).toEqual(rows);
  // Weekdays only; Fridays before the last 60 days, every weekday after.
  for (const row of rows)
    expect([1, 2, 3, 4, 5]).toContain(
      new Date(`${row.date}T00:00:00Z`).getUTCDay()
    );
  expect(
    rows
      .filter((row) => row.date < '2026-10-24')
      .every((row) => new Date(`${row.date}T00:00:00Z`).getUTCDay() === 5)
  ).toBe(true);
  expect(rows.filter((row) => row.date >= '2026-10-24').length).toBeGreaterThan(
    40
  );
  expect(rows.at(-1)?.date).toBe('2026-12-23');
  expect(rows.every((row) => Number(row.price) > 0)).toBe(true);
  // Each day's bar holds its open and close.
  for (const row of rows) {
    expect(Number(row.high)).toBeGreaterThanOrEqual(
      Math.max(Number(row.open), Number(row.price))
    );
    expect(Number(row.low)).toBeLessThanOrEqual(
      Math.min(Number(row.open), Number(row.price))
    );
    expect(Number(row.volume)).toBeGreaterThan(0);
  }
});
