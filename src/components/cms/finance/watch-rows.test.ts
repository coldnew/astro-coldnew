import { describe, expect, it } from 'vitest';
import type { Holding } from './InvestmentsTab';
import { dayGain, watchRows } from './watch-rows';

const holding = (over: Partial<Holding>): Holding => ({
  accountId: 'a',
  symbol: '2330',
  name: '台積電',
  currency: 'TWD',
  quantity: '10',
  cost: 0,
  average: '0',
  price: '1000',
  priceDate: '2026-12-20',
  priceSource: '',
  value: 1_000_000,
  unrealized: 0,
  realized: 0,
  dividends: 0,
  ...over,
});
const close = (date: string, price: string) => ({
  date,
  price,
  open: '',
  high: '',
  low: '',
  volume: '',
});

describe('watchRows', () => {
  it('lists holdings first, then watched symbols, with the daily change', () => {
    const rows = watchRows(
      [
        {
          symbol: '0050',
          name: '元大台灣50',
          priceMinor: 19_000,
          tradeDate: '2026-12-22',
        },
        { symbol: '2330', name: '', priceMinor: null, tradeDate: null },
        { symbol: 'VT', name: '', priceMinor: null, tradeDate: null },
      ],
      [holding({}), holding({ symbol: 'AAPL', quantity: '0' })],
      { '2330': [close('2026-12-21', '1000'), close('2026-12-22', '1050')] }
    );
    expect(rows.map((row) => row.symbol)).toEqual(['2330', '0050', 'VT']);
    expect(rows[0]).toMatchObject({
      price: 1050,
      change: 50,
      ratio: 0.05,
      name: '台積電',
    });
    expect(rows[0].held?.accountId).toBe('a');
    // One saved close and no history: a price but no change.
    expect(rows[1]).toMatchObject({
      price: 190,
      change: null,
      currency: 'TWD',
      held: undefined,
    });
    expect(rows[2]).toMatchObject({ price: null, currency: 'USD' });
  });
});

describe('dayGain', () => {
  it('adds shares × change per currency and skips symbols without two closes', () => {
    expect(
      dayGain(
        [
          holding({}),
          holding({ accountId: 'b', quantity: '5' }),
          holding({ symbol: 'VT', currency: 'USD' }),
        ],
        { '2330': [close('2026-12-21', '1000'), close('2026-12-22', '990.5')] }
      )
    ).toEqual({ TWD: -14_250 });
  });
});
