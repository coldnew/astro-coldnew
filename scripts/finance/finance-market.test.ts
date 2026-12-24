import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import {
  parseTpex,
  parseTwse,
  syncTwse,
  TPEX_DAILY_URL,
  TWSE_DAILY_URL,
} from './finance-market.mjs';
import { createFinanceStore } from './finance-store.mjs';

const row = {
  Code: '2330',
  Name: '台積電',
  Date: '1151105',
  ClosingPrice: '1,000.50',
};
it('validates official ROC dates and exact closing prices, refusing partial data', () => {
  expect(parseTwse([row], ['2330'])).toMatchObject([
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

it('Tiingo: latest close in cents, name from metadata once, key and errors', async () => {
  const { parseTiingo, tiingoQuotes, TIINGO_URL } = await import(
    './finance-tiingo.mjs'
  );
  expect(
    parseTiingo(
      [
        { date: '2026-12-09T00:00:00.000Z', close: 130.1 },
        { date: '2026-12-10T00:00:00.000Z', close: 131.456 },
      ],
      'VT',
      'Vanguard Total World'
    )
  ).toMatchObject({
    symbol: 'VT',
    name: 'Vanguard Total World',
    priceMinor: 13146,
    tradeDate: '2026-12-10',
    source: 'Tiingo',
  });
  expect(() => parseTiingo([], 'VT', '')).toThrow('沒有 VT');
  const asked: string[] = [];
  const fetchImpl = (async (url: string, init: RequestInit) => {
    asked.push(url);
    expect((init.headers as Record<string, string>).Authorization).toBe(
      'Token secret'
    );
    if (url.endsWith('/nope/prices')) return new Response('', { status: 404 });
    return Response.json(
      url.endsWith('/prices')
        ? [{ date: '2026-12-10T00:00:00.000Z', close: 500 }]
        : { name: 'Berkshire Hathaway Inc' }
    );
  }) as unknown as typeof fetch;
  const quotes = await tiingoQuotes(
    [
      { symbol: 'BRK.B', name: '' },
      { symbol: 'VT', name: 'Known' },
    ],
    { key: 'secret', fetchImpl }
  );
  expect(quotes.map((q) => [q.symbol, q.name, q.priceMinor])).toEqual([
    ['BRK.B', 'Berkshire Hathaway Inc', 50000],
    ['VT', 'Known', 50000],
  ]);
  // BRK.B is BRK-B there; a known name skips the metadata request.
  expect(asked).toEqual([
    `${TIINGO_URL}/brk-b/prices`,
    `${TIINGO_URL}/brk-b`,
    `${TIINGO_URL}/vt/prices`,
  ]);
  await expect(
    tiingoQuotes([{ symbol: 'NOPE', name: '' }], { key: 'secret', fetchImpl })
  ).rejects.toThrow('Tiingo 找不到 NOPE');
  await expect(
    tiingoQuotes([{ symbol: 'VT', name: '' }], { key: '', fetchImpl })
  ).rejects.toThrow('設定 → 行情');
  const denied = (async () =>
    new Response('', { status: 401 })) as unknown as typeof fetch;
  await expect(
    tiingoQuotes([{ symbol: 'VT', name: '' }], {
      key: 'bad',
      fetchImpl: denied,
    })
  ).rejects.toThrow('拒絕金鑰');
});

it('syncs Taiwan and US symbols together; a failing source keeps its old prices', async () => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-market-us-'))
  );
  const store = await createFinanceStore(root);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-06T08:00:00Z'));
  try {
    store.addSymbol('personal', '2330');
    store.addSymbol('personal', 'VT');
    expect(() => store.addSymbol('personal', 'vt')).toThrow('美股代號');
    expect(() => store.addSymbol('personal', '12')).toThrow('台股代號');
    let tiingoUp = true;
    const provider = (async (url: string) => {
      if (url === TWSE_DAILY_URL) return Response.json([row]);
      if (!tiingoUp) return new Response('', { status: 503 });
      return Response.json(
        url.endsWith('/prices')
          ? [{ date: '2026-11-05T00:00:00.000Z', close: 120.5 }]
          : { name: 'Vanguard Total World Stock ETF' }
      );
    }) as unknown as typeof fetch;
    const env = { TIINGO_API_KEY: 'secret' };
    expect(await syncTwse(store, 'personal', provider, env)).toMatchObject({
      updated: 2,
      provider: 'TWSE+Tiingo',
    });
    const quote = (symbol: string) =>
      store
        .snapshot('personal', '2026-11')
        .watchlist.find((item: { symbol: string }) => item.symbol === symbol);
    expect(quote('VT')).toMatchObject({
      name: 'Vanguard Total World Stock ETF',
      priceMinor: 12050,
      tradeDate: '2026-11-05',
    });
    // The US close joins the price history with its source.
    store.setPrice('personal', {
      symbol: 'VT',
      price: '1',
      date: '2026-01-01',
    });
    const broker = store.createAccount('personal', {
      id: crypto.randomUUID(),
      name: '美股',
      type: 'investment',
      currency: 'USD',
      opening: '1000',
    });
    store.createTrade('personal', {
      id: crypto.randomUUID(),
      kind: 'buy',
      accountId: broker.id,
      symbol: 'VT',
      date: '2026-11-01',
      quantity: '2',
      price: '100',
      fee: '0',
    });
    expect(store.investments('personal', broker.id).holdings[0]).toMatchObject({
      price: '120.5',
      priceSource: 'Tiingo',
      value: 24100,
    });
    // Tiingo down the next day: Taiwan still updates, VT keeps its price.
    vi.setSystemTime(new Date('2026-11-07T08:00:00Z'));
    tiingoUp = false;
    const partial = await syncTwse(store, 'personal', provider, env);
    expect(partial).toMatchObject({ updated: 1 });
    expect(partial.error).toContain('Tiingo 暫時無法使用（HTTP 503）');
    expect(store.snapshot('personal', '2026-11').sync?.error).toContain(
      'Tiingo'
    );
    expect(quote('VT')).toMatchObject({ priceMinor: 12050 });
    // Without a key, only the US part fails.
    vi.setSystemTime(new Date('2026-11-08T08:00:00Z'));
    const keyless = await syncTwse(store, 'personal', provider, {});
    expect(keyless.error).toContain('設定 → 行情');
    expect(keyless.updated).toBe(1);
    store.removeSymbol('personal', 'VT');
    expect(quote('VT')).toBeUndefined();
  } finally {
    vi.useRealTimers();
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

const otc = {
  Date: '1151105',
  SecuritiesCompanyCode: '00679B',
  CompanyName: '元大美債20年',
  Close: '26.35',
};
it('reads TPEx closes, refusing a day without trades', () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-06T08:00:00Z'));
  expect(
    parseTpex([otc, { ...otc, SecuritiesCompanyCode: '6488' }], ['00679B'])
  ).toMatchObject([
    {
      symbol: '00679B',
      name: '元大美債20年',
      priceMinor: 2635,
      tradeDate: '2026-11-05',
    },
  ]);
  // Not listed there: left out for the caller to report.
  expect(parseTpex([otc], ['6488'])).toEqual([]);
  expect(() => parseTpex([{ ...otc, Close: ' ---' }], ['00679B'])).toThrow(
    'TPEx 00679B 沒有可用收盤價'
  );
});

it('prices OTC symbols from TPEx only when TWSE lacks them', async () => {
  const root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-market-'))
  );
  const store = await createFinanceStore(root);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-11-06T08:00:00Z'));
  try {
    store.addSymbol('personal', '2330');
    const asked: string[] = [];
    const provider = (async (url: string) => {
      asked.push(url);
      return Response.json(url === TWSE_DAILY_URL ? [row] : [otc]);
    }) as unknown as typeof fetch;
    // Listed only: TPEx is never downloaded.
    expect(await syncTwse(store, 'personal', provider)).toMatchObject({
      updated: 1,
      provider: 'TWSE',
    });
    expect(asked).toEqual([TWSE_DAILY_URL]);
    vi.setSystemTime(new Date('2026-11-06T08:01:00Z'));
    store.addSymbol('personal', '00679B');
    store.addSymbol('personal', '9999');
    asked.length = 0;
    const result = await syncTwse(store, 'personal', provider);
    expect(asked).toEqual([TWSE_DAILY_URL, TPEX_DAILY_URL]);
    expect(result).toMatchObject({
      updated: 2,
      provider: 'TWSE+TPEx',
      error: '找不到 9999 的上市或上櫃收盤價，請確認代號；保留上次資料',
    });
    const quote = (symbol: string) =>
      store
        .snapshot('personal', '2026-11')
        .watchlist.find((item: { symbol: string }) => item.symbol === symbol);
    expect(quote('00679B')).toMatchObject({
      name: '元大美債20年',
      priceMinor: 2635,
    });
    expect(quote('2330')).toMatchObject({ priceMinor: 100050 });
  } finally {
    vi.useRealTimers();
    store.close();
    await rm(root, { recursive: true, force: true });
  }
});

it('keeps the day bar: open, high, low and volume in shares', async () => {
  const { barOf } = await import('./finance-market.mjs');
  expect(barOf('2,165.00', '2180', '2135.5', '23,705,444')).toEqual({
    open: '2165.00',
    high: '2180.00',
    low: '2135.50',
    volume: '23705444',
  });
  // TPEx month reports count 張 (1,000 shares); unreadable values are ''.
  expect(barOf('740', '--', '0', '10,402', 1000)).toEqual({
    open: '740.00',
    high: '',
    low: '',
    volume: '10402000',
  });
});
