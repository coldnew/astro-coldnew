import { expect, test } from 'vitest';
import {
  formatStockPrices,
  parseStockPrices,
  stockSummary,
} from './stock-chart';

test('reads stored closes, skipping bad or out-of-order entries', () => {
  expect(
    parseStockPrices(
      ' 2026-12-01:100  2026-12-02:x 2026-12-03:110.5 2026-12-02:90 2026-12-04:0\n2026-12-05:99 '
    )
  ).toEqual([
    { date: '2026-12-01', close: 100 },
    { date: '2026-12-03', close: 110.5 },
    { date: '2026-12-05', close: 99 },
  ]);
  expect(parseStockPrices('')).toEqual([]);
});

test('round trip with the fetched rows', () => {
  const text = formatStockPrices([
    ['2026-12-01', '2280'],
    ['2026-12-02', '2310'],
  ]);
  expect(text).toBe('2026-12-01:2280 2026-12-02:2310');
  expect(parseStockPrices(text)).toHaveLength(2);
});

test('summary: change, percent, high and low', () => {
  expect(
    stockSummary(
      parseStockPrices(
        '2026-12-01:100 2026-12-02:130 2026-12-03:90 2026-12-04:120'
      )
    )
  ).toMatchObject({ change: 20, percent: 20, high: 130, low: 90 });
  expect(stockSummary([])).toBeNull();
});
