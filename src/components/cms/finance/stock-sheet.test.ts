import { describe, expect, it } from 'vitest';
import {
  candles,
  candleUnit,
  dayFigures,
  type PriceRow,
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
