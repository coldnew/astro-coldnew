import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { parseTwse, syncTwse, TWSE_DAILY_URL } from './finance-market.mjs';
import { createFinanceStore } from './finance-store.mjs';

const row = {
  Code: '2330',
  Name: '台積電',
  Date: '1151105',
  ClosingPrice: '1,000.50',
};
it('validates official ROC dates and exact closing prices, refusing partial data', () => {
  expect(parseTwse([row], ['2330'])).toEqual([
    {
      symbol: '2330',
      name: '台積電',
      tradeDate: '2026-11-05',
      priceMinor: 100050,
    },
  ]);
  for (const rows of [
    [{ ...row, Date: '1150230' }],
    [{ ...row, ClosingPrice: '--' }],
    [{ ...row, ClosingPrice: 100 }],
    [row, row],
    [],
  ])
    expect(() => parseTwse(rows, ['2330'])).toThrow();
});
const originalTz = process.env.TZ;
afterEach(() => {
  vi.useRealTimers();
  process.env.TZ = originalTz;
});
it.each([
  // 01:00 on 6 November in Taipei is still 5 November in UTC.
  ['Asia/Taipei', '2026-11-05T17:00:00Z', '1151106', '1151107'],
  // 23:30 on 5 November in Los Angeles is already 6 November in UTC.
  ['America/Los_Angeles', '2026-11-06T07:30:00Z', '1151105', '1151106'],
])('in %s at %s a trade date is checked against the local calendar date', (zone, instant, latest, future) => {
  process.env.TZ = zone;
  vi.useFakeTimers();
  vi.setSystemTime(new Date(instant));
  expect(parseTwse([{ ...row, Date: latest }], ['2330'])).toHaveLength(1);
  expect(() => parseTwse([{ ...row, Date: future }], ['2330'])).toThrow(
    'TWSE 交易日期無效'
  );
});
it('syncs only watchlist symbols, rate-limits requests, and retains prices on failure', async () => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-market-'))
  );
  const store = await createFinanceStore(root);
  try {
    store.addSymbol('personal', '2330');
    let calls = 0;
    const provider = async (url: string) => {
      calls++;
      expect(url).toBe(TWSE_DAILY_URL);
      return Response.json([row]);
    };
    expect((await syncTwse(store, 'personal', provider)).updated).toBe(1);
    await expect(syncTwse(store, 'personal', provider)).rejects.toThrow(
      '30 秒'
    );
    expect(calls).toBe(1);
    expect(store.snapshot('personal', '2026-11').watchlist[0].priceMinor).toBe(
      100050
    );
    // Separate workspace starts without a cooldown and has a previous quote.
    store.addSymbol('blog', '2330');
    store.saveQuotes('blog', [
      {
        symbol: '2330',
        name: 'Previous',
        tradeDate: '2026-11-04',
        priceMinor: 90000,
      },
    ]);
    store.addSymbol('failed', '2330');
    await expect(
      syncTwse(
        store,
        'failed',
        async () => new Response('Unavailable', { status: 503 })
      )
    ).rejects.toThrow('503');
    expect(store.snapshot('failed', '2026-11').sync?.error).toContain('503');
    expect(store.snapshot('blog', '2026-11').watchlist[0].priceMinor).toBe(
      90000
    );
  } finally {
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});
