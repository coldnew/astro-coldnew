import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  buildImportRows,
  guessMapping,
  normaliseAmount,
  normaliseDate,
  parseCsvText,
} from './finance-import.mjs';
import { expectSplitRoundTrip } from './finance-split-roundtrip';
import { createFinanceStore } from './finance-store.mjs';

let root: string;
let store: Awaited<ReturnType<typeof createFinanceStore>>;
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-import-'))
  );
  store = await createFinanceStore(root);
});
afterEach(async () => {
  await expectSplitRoundTrip(root);
  store.close();
  await rm(root, { recursive: true, force: true });
});

it('reads dates and amounts the way banks write them', () => {
  expect(normaliseDate('2026/11/7')).toBe('2026-11-07');
  expect(normaliseDate('115/11/07')).toBe('2026-11-07');
  expect(normaliseDate('11/07/2026')).toBe('2026-11-07');
  expect(normaliseDate('07/11/2026', 'dmy')).toBe('2026-11-07');
  expect(normaliseDate('20261107')).toBe('2026-11-07');
  expect(normaliseDate('2026-02-30')).toBe('');
  expect(normaliseAmount('1,234.50')).toBe('1234.50');
  expect(normaliseAmount('NT$ 80')).toBe('80');
  expect(normaliseAmount('(120)')).toBe('-120');
  expect(normaliseAmount('-30')).toBe('-30');
  expect(normaliseAmount('＄99')).toBe('99');
  expect(normaliseAmount('abc')).toBeNull();
  expect(normaliseAmount('')).toBeNull();
});

it('parses CSV, guesses columns and builds rows from signed or split amounts', () => {
  const rows = parseCsvText(
    '﻿交易日期,摘要,支出,存入,備註\r\n115/11/01,"超商, 7-11",120,,早餐\r\n115/11/02,薪資,,50000,\r\n\r\n115/11/03,壞日期?,x,,\r\n'
  );
  expect(rows).toHaveLength(4);
  const mapping = guessMapping(rows[0]);
  expect(mapping).toMatchObject({
    date: 0,
    payee: 1,
    expense: 2,
    income: 3,
    memo: 4,
    amount: -1,
  });
  const built = buildImportRows(rows.slice(1), mapping);
  expect(
    built.map((r) => [r.date, r.kind, r.amount, r.payee, r.error])
  ).toEqual([
    ['2026-11-01', 'expense', '120', '超商, 7-11', ''],
    ['2026-11-02', 'income', '50000', '薪資', ''],
    ['2026-11-03', null, '', '壞日期?', '金額無法辨識'],
  ]);
  const signed = buildImportRows(
    [
      ['2026-11-05', '-80', 'x'],
      ['2026-11-06', '300', 'y'],
    ],
    { date: 0, amount: 1, payee: 2 },
    { sign: 'expense-positive' }
  );
  expect(signed.map((r) => [r.kind, r.amount])).toEqual([
    ['income', '80'],
    ['expense', '300'],
  ]);
  expect(() => buildImportRows([], { date: -1, amount: 0 })).toThrow(
    '請選擇日期欄位'
  );
});

it('imports new rows once, all or nothing, and can be undone', async () => {
  const bank = randomUUID();
  store.createAccount('personal', {
    id: bank,
    name: '銀行',
    currency: 'TWD',
    opening: '0',
  });
  store.createTransaction('personal', {
    id: randomUUID(),
    kind: 'expense',
    accountId: bank,
    amount: '120',
    date: '2026-11-01',
    payee: '超商',
    category: '飲食',
  });
  const rows = buildImportRows(
    [
      ['2026-11-01', '-120', '超商'],
      ['2026-11-01', '-120', '超商'],
      ['2026-11-02', '50000', '公司'],
    ],
    { date: 0, amount: 1, payee: 2 }
  );
  const preview = store.previewImport('personal', { accountId: bank, rows });
  // The account has one; the file's second copy is new.
  expect(preview.map((r: { status: string }) => r.status)).toEqual([
    'duplicate',
    'new',
    'new',
  ]);
  const result = store.commitImport('personal', {
    accountId: bank,
    rows,
    fileName: 'nov.csv',
  });
  expect(result).toMatchObject({ imported: 2, skipped: 1 });
  expect(store.query('personal', { accountId: bank }).entries).toHaveLength(3);
  // Importing again finds nothing new.
  expect(() =>
    store.commitImport('personal', { accountId: bank, rows })
  ).toThrow('沒有新的交易可以匯入');
  // One bad row stops the whole file.
  const bad = buildImportRows(
    [
      ['2026-11-09', '-5', 'ok'],
      ['oops', '-5', 'x'],
    ],
    { date: 0, amount: 1, payee: 2 }
  );
  expect(() =>
    store.commitImport('personal', { accountId: bank, rows: bad })
  ).toThrow('第 2 列：日期無法辨識，沒有匯入任何資料');
  expect(store.query('personal', { accountId: bank }).entries).toHaveLength(3);
  expect(store.importList('personal')).toEqual([
    expect.objectContaining({ fileName: 'nov.csv', count: 2 }),
  ]);
  expect(store.undoImport('personal', result.id)).toEqual({ removed: 2 });
  expect(store.query('personal', { accountId: bank }).entries).toHaveLength(1);
  expect(store.importList('personal')).toEqual([]);
});
