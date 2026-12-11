import { expect, test } from 'vitest';
import { allocation, performanceSeries } from './portfolio';

const holdings = [
  {
    accountId: 'a',
    symbol: '0050',
    name: '元大台灣50',
    currency: 'TWD',
    value: 600,
  },
  {
    accountId: 'b',
    symbol: '0050',
    name: '元大台灣50',
    currency: 'TWD',
    value: 200,
  },
  { accountId: 'b', symbol: '2330', name: '', currency: 'TWD', value: 200 },
  { accountId: 'b', symbol: 'SOLD', name: '', currency: 'TWD', value: 0 },
  { accountId: 'c', symbol: 'VT', name: '', currency: 'USD', value: 50 },
];
const names = (id: string) => ({ a: '國泰', b: '元大', c: '美股' })[id] ?? '';

test('by holding: one slice per symbol across accounts, largest first', () => {
  expect(allocation(holdings, 'holding', names)).toEqual([
    {
      currency: 'TWD',
      total: 1000,
      slices: [
        { key: '0050', label: '0050 元大台灣50', value: 800, share: 0.8 },
        { key: '2330', label: '2330', value: 200, share: 0.2 },
      ],
    },
    {
      currency: 'USD',
      total: 50,
      slices: [{ key: 'VT', label: 'VT', value: 50, share: 1 }],
    },
  ]);
});

test('by account', () => {
  expect(allocation(holdings, 'account', names)[0].slices).toEqual([
    { key: 'a', label: '國泰', value: 600, share: 0.6 },
    { key: 'b', label: '元大', value: 400, share: 0.4 },
  ]);
});

test('a currency series with gains at the start and end', () => {
  const series = performanceSeries(
    [
      { date: '2026-01-31', currencies: [] },
      {
        date: '2026-02-28',
        currencies: [{ currency: 'TWD', value: 600, cost: 500, income: 100 }],
      },
    ],
    'TWD'
  );
  expect(series.rows).toEqual([
    { date: '2026-01-31', value: 0, cost: 0, income: 0 },
    { date: '2026-02-28', value: 600, cost: 500, income: 100 },
  ]);
  expect(series.startGain).toBe(0);
  expect(series.endGain).toBe(200);
});
