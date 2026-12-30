import { describe, expect, it } from 'vitest';
import {
  axisDate,
  candles,
  candleUnit,
  dayFigures,
  type PriceRow,
  priceTicks,
  rangeStart,
} from './stock-sheet';

const row = (
  date: string,
  price: string,
  bar: Partial<PriceRow> = {}
): PriceRow => ({
  date,
  price,
  open: '',
  high: '',
  low: '',
  volume: '',
  ...bar,
});

describe('stock sheet', () => {
  it('picks the first day and candle size for each range', () => {
    expect(rangeStart('1w', '2026-12-23')).toBe('2026-12-16');
    expect(rangeStart('1y', '2026-12-23')).toBe('2025-12-23');
    expect(
      ['1m', '6m', '1y', '2y', '5y'].map((r) => candleUnit(r as never))
    ).toEqual(['day', 'day', 'week', 'week', 'month']);
  });

  it('builds candles, filling a missing bar from the closes', () => {
    const rows = [
      row('2026-12-14', '100', { open: '98', high: '101', low: '97' }),
      row('2026-12-15', '103'),
      row('2026-12-21', '99', { open: '102', high: '104', low: '98' }),
    ];
    expect(candles(rows, 'day')).toEqual([
      { date: '2026-12-14', open: 98, high: 101, low: 97, close: 100 },
      // No bar: opens at the previous close.
      { date: '2026-12-15', open: 100, high: 103, low: 100, close: 103 },
      { date: '2026-12-21', open: 102, high: 104, low: 98, close: 99 },
    ]);
    // Monday 14th and Tuesday 15th are one week; the 21st starts the next.
    expect(candles(rows, 'week')).toEqual([
      { date: '2026-12-14', open: 98, high: 103, low: 97, close: 103 },
      { date: '2026-12-21', open: 102, high: 104, low: 98, close: 99 },
    ]);
    expect(candles(rows, 'month')).toHaveLength(1);
  });

  it('sums up the latest day and the year', () => {
    const figures = dayFigures([
      row('2025-12-01', '50', { high: '60', low: '40' }),
      row('2026-06-01', '80', { volume: '1000' }),
      row('2026-12-22', '100', { volume: '3000' }),
      row('2026-12-23', '95', {
        open: '99',
        high: '101',
        low: '94',
        volume: '2000',
      }),
    ]);
    expect(figures).toMatchObject({
      date: '2026-12-23',
      open: 99,
      high: 101,
      low: 94,
      close: 95,
      volume: 2000,
      change: -5,
      averageVolume: 2000,
      // 2025-12-01 is more than a year before the latest day.
      high52: 101,
      low52: 80,
    });
    expect(figures?.ratio).toBeCloseTo(-0.05);
    expect(dayFigures([])).toBeNull();
  });
});

describe('IRR', () => {
  it('annualizes money-weighted returns', async () => {
    const { holdingFlows, xirr } = await import('./stock-sheet');
    // 1,000 in, 1,100 back a year later: 10% a year.
    expect(
      xirr([
        { date: '2025-01-01', amount: -1000 },
        { date: '2026-01-01', amount: 1100 },
      ])
    ).toBeCloseTo(0.1, 4);
    // Doubling in two years: about 41.4%.
    expect(
      xirr([
        { date: '2024-01-01', amount: -100 },
        { date: '2026-01-01', amount: 200 },
      ])
    ).toBeCloseTo(Math.SQRT2 - 1, 2);
    expect(xirr([{ date: '2026-01-01', amount: -5 }])).toBeNull();
    expect(
      xirr([
        { date: '2026-01-01', amount: -5 },
        { date: '2026-01-01', amount: 6 },
      ])
    ).toBeNull();
    const flows = holdingFlows(
      [
        { date: '2025-01-01', kind: 'buy', amount: 100000, fee: 2000 },
        { date: '2025-06-01', kind: 'dividend', amount: 3000, fee: 0 },
        { date: '2025-07-01', kind: 'split', amount: 0, fee: 0 },
        { date: '2025-09-01', kind: 'sell', amount: 50000, fee: 1000 },
      ],
      80000,
      '2026-01-01'
    );
    expect(flows).toEqual([
      { date: '2025-01-01', amount: -102000 },
      { date: '2025-06-01', amount: 3000 },
      { date: '2025-09-01', amount: 49000 },
      { date: '2026-01-01', amount: 80000 },
    ]);
    expect(xirr(flows)).toBeGreaterThan(0.2);
  });
});

it("IRR over a period starts from the holding at that day's close", async () => {
  const { periodFlows, xirr } = await import('./stock-sheet');
  const trades = [
    { date: '2024-01-01', kind: 'buy', quantity: '10', amount: 50000, fee: 0 },
    { date: '2025-03-01', kind: 'split', quantity: '2', amount: 0, fee: 0 },
  ];
  const rows = [
    { date: '2024-12-31', price: '80' },
    { date: '2025-01-02', price: '90' },
  ];
  // 10 shares at 80 on the period's first day, worth 880 a year later: 10%.
  const flows = periodFlows(
    trades,
    rows,
    88000,
    '2026-01-01',
    '2025-01-01',
    100
  );
  expect(flows?.[0]).toEqual({ date: '2025-01-01', amount: -80000 });
  expect(xirr(flows ?? [])).toBeCloseTo(0.1, 2);
  // Before the first trade: the whole history.
  expect(
    periodFlows(trades, rows, 88000, '2026-01-01', '2023-01-01', 100)?.[0]
  ).toEqual({ date: '2024-01-01', amount: -50000 });
  // No close stored on or before the day: unknown.
  expect(
    periodFlows(trades, [], 88000, '2026-01-01', '2025-01-01', 100)
  ).toBeNull();
});

describe('priceTicks', () => {
  it('picks round levels inside the range', () => {
    expect(priceTicks(25.7, 27.3)).toEqual([26, 26.5, 27]);
    expect(priceTicks(812, 1093)).toEqual([900, 1000]);
    expect(priceTicks(0.31, 0.44)).toEqual([0.35, 0.4]);
  });
  it('handles a flat or empty range', () => {
    expect(priceTicks(10, 10)).toEqual([10]);
    expect(
      priceTicks(Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY)
    ).toEqual([]);
  });
});

describe('axisDate', () => {
  it('shortens dates for the time axis', () => {
    expect(axisDate('2026-03-05', 'day')).toBe('3/5');
    expect(axisDate('2026-03-05', 'month')).toBe('2026/3');
  });
});
