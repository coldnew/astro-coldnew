import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createFinanceStore, moneyMinor } from './finance-store.mjs';

let root: string;
let store: Awaited<ReturnType<typeof createFinanceStore>>;
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'notes-finance-'))
  );
  store = await createFinanceStore(root);
});
afterEach(async () => {
  store.close();
  await rm(root, { recursive: true, force: true });
});
const account = (name: string, currency = 'TWD', workspace = 'personal') =>
  store.createAccount(workspace, {
    id: randomUUID(),
    name,
    currency,
    opening: '1000',
  });
const entry = (accountId: string, extra = {}) => ({
  id: randomUUID(),
  accountId,
  amount: '12.34',
  kind: 'expense',
  date: '2026-11-06',
  category: '飲食',
  ...extra,
});
describe('exact financial records', () => {
  it('parses decimal money without floating point rounding', () => {
    expect(moneyMinor('0.29', 'TWD')).toBe(29);
    expect(moneyMinor('-12.34', 'USD', true)).toBe(-1234);
    expect(moneyMinor('123', 'JPY')).toBe(123);
    for (const value of [
      '1.001',
      'NaN',
      '1e3',
      '-1',
      'Infinity',
      '1000000000000',
    ])
      expect(() => moneyMinor(value, 'TWD')).toThrow();
    expect(() => moneyMinor(0.1, 'TWD')).toThrow();
    expect(() => moneyMinor('1.0', 'JPY')).toThrow();
  });
  it('separates openings, transfers, income, expense and currencies', () => {
    const bank = account('銀行'),
      cash = account('現金');
    account('美金', 'USD');
    store.createTransaction('personal', entry(bank.id), 'page-a');
    store.createTransaction(
      'personal',
      entry(bank.id, { kind: 'income', amount: '500' }),
      'page-a'
    );
    store.createTransaction(
      'personal',
      entry(bank.id, { kind: 'transfer', toAccountId: cash.id, amount: '200' }),
      'page-b'
    );
    const data = store.snapshot('personal', '2026-11');
    expect(data.accounts.find((a: any) => a.id === bank.id)?.balance).toBe(
      128766
    );
    expect(data.accounts.find((a: any) => a.id === cash.id)?.balance).toBe(
      120000
    );
    expect(data.totals.map((a: any) => a.kind).sort()).toEqual([
      'expense',
      'income',
    ]);
    expect(data.totals.find((a: any) => a.kind === 'expense')?.amount).toBe(
      -1234
    );
    expect(
      data.entries
        .find((a: any) => a.kind === 'transfer')
        ?.postings.reduce((sum: number, p: any) => sum + p.amount, 0)
    ).toBe(0);
    expect(data.entries.every((e: any) => e.pageId.startsWith('page-'))).toBe(
      true
    );
  });
  it('rejects invalid dates, cross-workspace and cross-currency transfers atomically', () => {
    const a = account('現金'),
      b = account('美元', 'USD'),
      c = account('其他', 'TWD', 'blog');
    for (const patch of [
      { date: '2026-02-30' },
      { amount: '0' },
      { kind: 'transfer', toAccountId: b.id },
      { kind: 'transfer', toAccountId: c.id },
      { kind: 'transfer', toAccountId: a.id },
    ])
      expect(() =>
        store.createTransaction('personal', entry(a.id, patch), 'page')
      ).toThrow();
    expect(store.snapshot('personal', '2026-11').entries).toHaveLength(0);
    expect(() => store.snapshot('personal', '2026-13')).toThrow();
    expect(() =>
      store.createTransaction('blog', entry(a.id), 'page')
    ).toThrow();
  });
  it('deduplicates retries, conflicts on changed payload, and restores soft-deleted entries with revisions', () => {
    const a = account('現金'),
      payload = entry(a.id);
    const first = store.createTransaction('personal', payload, 'page');
    expect(store.createTransaction('personal', payload, 'page').id).toBe(
      first.id
    );
    expect(() =>
      store.createTransaction('personal', { ...payload, amount: '99' }, 'page')
    ).toThrow();
    store.setDeleted('personal', { id: first.id, revision: 1, deleted: true });
    expect(store.snapshot('personal', '2026-11').totals).toEqual([]);
    expect(store.snapshot('personal', '2026-11').accounts[0].balance).toBe(
      100000
    );
    expect(() =>
      store.setDeleted('personal', {
        id: first.id,
        revision: 1,
        deleted: false,
      })
    ).toThrow();
    store.setDeleted('personal', { id: first.id, revision: 2, deleted: false });
    expect(store.snapshot('personal', '2026-11').totals[0].amount).toBe(-1234);
    expect(store.exportData('blog').transactions).toEqual([]);
  });
  it('persists across reopen and produces a valid online backup', async () => {
    const a = account('現金');
    store.createTransaction('personal', entry(a.id), 'page');
    const file = await store.backup();
    const backup = new DatabaseSync(file, { readOnly: true });
    expect(
      backup.prepare('PRAGMA integrity_check').get()?.integrity_check
    ).toBe('ok');
    expect(
      backup.prepare('SELECT count(*) AS count FROM transactions').get()?.count
    ).toBe(1);
    backup.close();
    store.close();
    store = await createFinanceStore(root);
    expect(store.snapshot('personal', '2026-11').totals[0].amount).toBe(-1234);
  });
  it('retains previous quotes after failed sync', () => {
    store.addSymbol('personal', '2330');
    store.saveQuotes('personal', [
      {
        symbol: '2330',
        name: '台積電',
        priceMinor: 100000,
        tradeDate: '2026-11-05',
      },
    ]);
    store.saveQuotes('personal', [], '行情服務暫時無法使用');
    const data = store.snapshot('personal', '2026-11');
    expect(data.watchlist[0].priceMinor).toBe(100000);
    expect(data.sync?.error).toBe('行情服務暫時無法使用');
    expect(store.snapshot('blog', '2026-11').watchlist).toEqual([]);
  });
});

it('archives watchlist items without losing quotes and migrates an existing v1 database', async () => {
  store.addSymbol('personal', '2330');
  store.saveQuotes('personal', [
    {
      symbol: '2330',
      name: '台積電',
      priceMinor: 100000,
      tradeDate: '2026-11-05',
    },
  ]);
  store.removeSymbol('personal', '2330');
  expect(store.snapshot('personal', '2026-11').watchlist).toEqual([]);
  store.addSymbol('personal', '2330');
  expect(store.snapshot('personal', '2026-11').watchlist[0].priceMinor).toBe(
    100000
  );
  store.close();
  const db = new DatabaseSync(path.join(root, 'data/finance.sqlite'));
  db.exec('ALTER TABLE watchlist DROP COLUMN active; PRAGMA user_version=1;');
  db.close();
  store = await createFinanceStore(root);
  expect(store.snapshot('personal', '2026-11').watchlist[0].priceMinor).toBe(
    100000
  );
});
