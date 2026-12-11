import { expect, it } from 'vitest';
import {
  marketHistory,
  parseTpexMonth,
  parseTwseMonth,
} from './market-history.mjs';

const month = (ym: string, days: [string, string][]) => ({
  stat: 'OK',
  title: `115年 2330 台積電           各日成交資訊`,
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
  data: days.map(([d, close]) => [
    `115/${ym}/${d}`,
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

it('parses a month: name, ROC dates, commas, days without trades', () => {
  expect(
    parseTwseMonth(
      month('12', [
        ['01', '2,280.00'],
        ['02', '--'],
        ['03', '2,315.50'],
      ]),
      '2330'
    )
  ).toEqual({
    name: '台積電',
    rows: [
      ['2026-12-01', '2280'],
      ['2026-12-03', '2315.5'],
    ],
  });
  expect(
    parseTwseMonth({ stat: '很抱歉，沒有符合條件的資料!' }, '2330')
  ).toEqual({
    name: '',
    rows: [],
  });
  expect(() => parseTwseMonth({ stat: 'OK', fields: [] }, '2330')).toThrow(
    '格式無效'
  );
});

it('fetches each month oldest first, caches finished months, goes weekly past six months', async () => {
  const asked: string[] = [];
  const fetchImpl = (async (url: URL) => {
    const date = url.searchParams.get('date') ?? '';
    asked.push(date);
    const ym = date.slice(4, 6);
    // Nothing before November 2026 (not listed yet).
    const body =
      date >= '20261101'
        ? month(ym, [
            ['01', '100'],
            ['02', '101'],
            ['09', '102'],
          ])
        : { stat: '很抱歉，沒有符合條件的資料!' };
    return new Response(JSON.stringify(body));
  }) as unknown as typeof fetch;
  const result = await marketHistory('2330', 2, {
    fetchImpl,
    on: '2026-12-15',
    pause: 0,
  });
  // The latest two months find it on TWSE; each month is asked once.
  expect(asked).toEqual(['20261201', '20261101']);
  expect(result).toMatchObject({
    symbol: '2330',
    name: '台積電',
    source: 'TWSE',
    asOf: '2026-12-09',
  });
  expect(result.prices).toHaveLength(6);
  // November is cached now; December (unfinished) is asked again.
  asked.length = 0;
  const year = await marketHistory('2330', 12, {
    fetchImpl,
    on: '2026-12-15',
    pause: 0,
  });
  expect(asked).not.toContain('20261101');
  expect(asked).toContain('20261201');
  expect(asked.slice(0, 2)).toEqual(['20261201', '20260101']);
  expect(asked.filter((d) => d === '20261201')).toHaveLength(1);
  // Weekly (Monday to Sunday): 11-01 is a Sunday and ends its week;
  // 12-01 (Tue) and 12-02 (Wed) share one, and the later is kept.
  expect(year.prices.map((p) => p[0])).toEqual([
    '2026-11-01',
    '2026-11-02',
    '2026-11-09',
    '2026-12-02',
    '2026-12-09',
  ]);
});

it('refuses bad symbols, no data and blocked responses', async () => {
  const empty = (async () =>
    new Response(JSON.stringify({ stat: 'none' }))) as unknown as typeof fetch;
  await expect(
    marketHistory('abc', 3, { fetchImpl: empty, pause: 0 })
  ).rejects.toThrow('請輸入四至六位');
  await expect(
    marketHistory('9999', 1, { fetchImpl: empty, on: '2026-12-15', pause: 0 })
  ).rejects.toThrow('找不到 9999');
  const html = (async () => new Response('<html>')) as unknown as typeof fetch;
  await expect(
    marketHistory('2317', 1, { fetchImpl: html, on: '2026-12-15', pause: 0 })
  ).rejects.toThrow('暫時拒絕');
});

const tpexMonth = (days: [string, string][]) => ({
  tables: [
    {
      title: '個股日成交資訊',
      subtitle: '6488 環球晶 115年12月',
      data: days.map(([d, close]) => [
        `115/12/${d}`,
        '1',
        '1',
        '1',
        '1',
        '1',
        close,
        '0',
        '1',
      ]),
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
    },
  ],
  code: '6488',
  name: '環球晶',
  stat: 'ok',
});

it('parses a TPEx month', () => {
  expect(
    parseTpexMonth(
      tpexMonth([
        ['01', '618.00'],
        ['11', '1,505.50'],
      ])
    )
  ).toEqual({
    name: '環球晶',
    rows: [
      ['2026-12-01', '618'],
      ['2026-12-11', '1505.5'],
    ],
  });
  expect(
    parseTpexMonth({ tables: [{ data: [], fields: [] }], name: '', stat: 'ok' })
  ).toEqual({ name: '', rows: [] });
});

it('finds a stock on TPEx when TWSE has none, or asks TPEx directly', async () => {
  const asked: string[] = [];
  const fetchImpl = (async (url: URL) => {
    asked.push(`${url.hostname}:${url.searchParams.get('date')}`);
    return new Response(
      JSON.stringify(
        url.hostname === 'www.tpex.org.tw'
          ? url.searchParams.get('code') === '6488' &&
            url.searchParams.get('date') === '2026/12/01'
            ? tpexMonth([
                ['01', '618.00'],
                ['11', '505.00'],
              ])
            : { tables: [{ data: [], fields: [] }], name: '', stat: 'ok' }
          : { stat: '很抱歉，沒有符合條件的資料!' }
      )
    );
  }) as unknown as typeof fetch;
  const found = await marketHistory('6488', 2, {
    fetchImpl,
    on: '2026-12-15',
    pause: 0,
  });
  expect(found).toMatchObject({
    symbol: '6488',
    name: '環球晶',
    source: 'TPEx',
    asOf: '2026-12-11',
  });
  expect(asked).toEqual([
    'www.twse.com.tw:20261201',
    'www.twse.com.tw:20261101',
    'www.tpex.org.tw:2026/12/01',
    'www.tpex.org.tw:2026/11/01',
  ]);
  // A known market skips the search (November on TPEx is cached).
  asked.length = 0;
  await marketHistory('6488', 2, {
    fetchImpl,
    on: '2026-12-15',
    pause: 0,
    market: 'TPEx',
  });
  expect(asked).toEqual(['www.tpex.org.tw:2026/12/01']);
  await expect(
    marketHistory('6488', 2, { fetchImpl, pause: 0, market: 'NYSE' })
  ).rejects.toThrow('市場只能是');
  await expect(
    marketHistory('9998', 1, { fetchImpl, on: '2026-12-15', pause: 0 })
  ).rejects.toThrow('找不到 9998 的上市或上櫃行情');
});
