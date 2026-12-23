import { describe, expect, it } from 'vitest';
import type { Holding } from './InvestmentsTab';
import {
  accountSeries,
  dailyChange,
  heldNow,
  linePoints,
  monthBest,
  seriesChange,
  signedPercent,
} from './investment-account';

const holding = (fields: Partial<Holding>) =>
  ({
    accountId: 'b',
    symbol: 'X',
    name: '',
    currency: 'USD',
    quantity: '1',
    cost: 0,
    average: '0',
    price: '1',
    priceDate: '',
    priceSource: '',
    value: 0,
    unrealized: 0,
    realized: 0,
    dividends: 0,
    ...fields,
  }) as Holding;

describe('investment account page', () => {
  it('adds cash to the holdings value at each point', () => {
    const series = accountSeries(
      [
        { date: 'a', cash: 1000, currencies: [] },
        {
          date: 'b',
          cash: 100,
          currencies: [
            { currency: 'USD', value: 1150, cost: 900 },
            { currency: 'TWD', value: 9999, cost: 1 },
          ],
        },
      ],
      'USD'
    );
    expect(series).toEqual([1000, 1250]);
    expect(seriesChange(series)).toEqual({ amount: 250, ratio: 0.25 });
    expect(seriesChange([0, 5]).ratio).toBeNull();
  });

  it('lists what is still held, largest first', () => {
    expect(
      heldNow([
        holding({ symbol: 'A', value: 5 }),
        holding({ symbol: 'SOLD', quantity: '0', value: 0 }),
        holding({ symbol: 'B', value: 50 }),
      ]).map((item) => item.symbol)
    ).toEqual(['B', 'A']);
  });

  it('measures the daily change and the best holding this month', () => {
    expect(dailyChange([{ price: '200' }, { price: '198' }])).toBeCloseTo(
      -0.01
    );
    expect(dailyChange([{ price: '1' }])).toBeNull();
    const prices = {
      TSLA: [
        { date: '2026-11-28', price: '100' },
        { date: '2026-12-22', price: '101.7' },
      ],
      VT: [
        { date: '2026-12-02', price: '50' },
        { date: '2026-12-22', price: '50.5' },
      ],
      NEW: [{ date: '2026-12-22', price: '9' }],
    };
    const best = monthBest(
      [
        holding({ symbol: 'VT' }),
        holding({ symbol: 'TSLA' }),
        holding({ symbol: 'NEW' }),
      ],
      prices,
      '2026-12-23'
    );
    expect(best?.symbol).toBe('TSLA');
    expect(best?.ratio).toBeCloseTo(0.017);
    expect(
      monthBest([holding({ symbol: 'NEW' })], prices, '2026-12-23')
    ).toBeNull();
    expect(signedPercent(0.017)).toBe('+1.7%');
    expect(signedPercent(-0.0083, 2)).toBe('−0.83%');
  });

  it('scales a line into its box', () => {
    expect(linePoints([1, 3, 2], 100, 10)).toBe('0,10 50,0 100,5');
    expect(linePoints([5], 100, 10)).toBe('50,10');
    expect(linePoints([], 100, 10)).toBe('');
  });
});
