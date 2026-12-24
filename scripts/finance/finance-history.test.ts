import { afterEach, expect, it, vi } from 'vitest';
import {
  backfillPrices,
  parseTaiwanMonth,
  parseTiingoRange,
} from './finance-history.mjs';

afterEach(() => vi.useRealTimers());
const twse = (rows: string[][]) => ({
  stat: 'OK',
  fields: [
    '日期',
    '成交股數',
    '成交金額',
    '開盤價',
    '最高價',
    '最低價',
    '收盤價',
    '漲跌價差',
    '成交筆數',
    '註記',
  ],
  data: rows.map(([date, close]) => [
    date,
    '1',
    '1',
    '1',
    '1',
    '1',
    close,
    '0',
    '1',
    '',
  ]),
});
const tpex = (rows: string[][]) => ({
  stat: 'ok',
  tables: [
    {
      fields: [
        '日 期',
        '成交張數',
        '成交仟元',
        '開盤',
        '最高',
        '最低',
        '收盤',
        '漲跌',
        '筆數',
      ],
      data: rows.map(([date, close]) => [
        date,
        '1',
        '1',
        '1',
        '1',
        '1',
        close,
        '0',
        '1',
      ]),
    },
  ],
});
const NONE = { stat: '很抱歉，沒有符合條件的資料!', total: 0 };

it('reads TWSE and TPEx month reports', () => {
  vi.useFakeTimers({ now: new Date('2026-12-23T08:00:00Z'), toFake: ['Date'] });
  expect(
    parseTaiwanMonth(
      'TWSE',
      twse([
        ['115/11/02', '2,330.00'],
        ['115/11/03', '--'],
      ]),
      '2330',
      '2026-11'
    )
  ).toMatchObject([
    {
      symbol: '2330',
      date: '2026-11-02',
      price: '2330.00',
      source: 'TWSE歷史',
    },
  ]);
  expect(parseTaiwanMonth('TWSE', NONE, '6488', '2026-11')).toEqual([]);
  expect(
    parseTaiwanMonth('TPEx', tpex([['115/11/02', '760.00']]), '6488', '2026-11')
  ).toMatchObject([
    {
      symbol: '6488',
      date: '2026-11-02',
      price: '760.00',
      source: 'TPEx歷史',
      // The report counts 張: 1 lot is 1,000 shares.
      open: '1.00',
      volume: '1000',
    },
  ]);
  expect(
    parseTaiwanMonth(
      'TPEx',
      { stat: 'ok', tables: [{ data: [] }] },
      'X',
      '2026-11'
    )
  ).toEqual([]);
  // A row from another month, or a price that is not a number, is refused.
  expect(() =>
    parseTaiwanMonth('TWSE', twse([['115/10/30', '1']]), '2330', '2026-11')
  ).toThrow('日期無效');
  expect(() =>
    parseTaiwanMonth('TWSE', twse([['115/11/02', 'abc']]), '2330', '2026-11')
  ).toThrow('收盤價格式無效');
  expect(
    parseTiingoRange(
      [{ date: '2026-12-01T00:00:00.000Z', close: 123.456 }],
      'VT'
    )
  ).toMatchObject([
    { symbol: 'VT', date: '2026-12-01', price: '123.46', source: 'Tiingo歷史' },
  ]);
  expect(() =>
    parseTiingoRange([{ date: '2026-12-01', close: -1 }], 'VT')
  ).toThrow('收盤價無效');
});

it('backfills newest months first, falls back to TPEx and stops before listing', async () => {
  vi.useFakeTimers({ now: new Date('2026-12-23T08:00:00Z'), toFake: ['Date'] });
  const saved: { symbol: string; date: string }[] = [];
  const needs = [
    {
      symbol: '6488',
      currency: 'TWD',
      months: ['2026-09', '2026-10', '2026-11', '2026-12'],
    },
    { symbol: 'VT', currency: 'USD', months: ['2026-12'] },
  ];
  const store = {
    historyNeeds: () =>
      needs.map((need) => ({
        ...need,
        months: need.months.filter(
          (m) =>
            !saved.some(
              (row) => row.symbol === need.symbol && row.date.startsWith(m)
            )
        ),
      })),
    savePrices: (_: string, rows: { symbol: string; date: string }[]) => {
      saved.push(...rows);
      return rows.length;
    },
  };
  const calls: string[] = [];
  const fetchImpl = (async (url: string) => {
    calls.push(url);
    const tw = /twse/.test(url);
    const month = tw
      ? /date=2026(\d\d)/.exec(url)?.[1]
      : /date=2026%2F(\d\d)/.exec(url)?.[1];
    const body = tw
      ? NONE
      : month === '10' || month === '09'
        ? tpex([])
        : tpex([[`115/${month}/02`, '700']]);
    return new Response(JSON.stringify(body));
  }) as never;
  const result = await backfillPrices(store, 'w', {
    fetchImpl,
    env: {},
    budget: 20,
    pause: 0,
  });
  // TWSE once (it lacks 6488), then TPEx only: Dec, Nov, then Oct is empty
  // (before listing) so September is never asked for.
  expect(calls.filter((url) => /twse/.test(url))).toHaveLength(1);
  expect(calls.filter((url) => /tpex/.test(url))).toHaveLength(3);
  expect(saved.map((row) => row.date)).toEqual(['2026-12-02', '2026-11-02']);
  expect(result).toMatchObject({ saved: 2, requests: 4, remaining: 1 });
  expect(result.error).toMatch('Tiingo API 金鑰');

  // With a key, US closes come in one range request; the budget is kept.
  const us = (async (url: string) => {
    calls.push(url);
    return new Response(
      JSON.stringify([{ date: '2026-12-22T00:00:00.000Z', close: 140 }])
    );
  }) as never;
  calls.length = 0;
  needs.splice(0, 1);
  const second = await backfillPrices(store, 'w', {
    fetchImpl: us,
    env: { TIINGO_API_KEY: 'k' },
    budget: 1,
    pause: 0,
  });
  expect(calls).toEqual([
    'https://api.tiingo.com/tiingo/daily/vt/prices?startDate=2026-12-01&endDate=2026-12-23',
  ]);
  expect(second).toEqual({ saved: 1, requests: 1, remaining: 0 });
});
