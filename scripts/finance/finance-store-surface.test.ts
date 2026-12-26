import { randomUUID } from 'node:crypto';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { expectSplitRoundTrip } from './finance-split-roundtrip';
import * as financeStore from './finance-store.mjs';

// Locks what callers see of finance-store.mjs (module exports and the
// store object) and the store methods no other test calls directly.
const { createFinanceStore } = financeStore;
let root: string;
let store: Awaited<ReturnType<typeof createFinanceStore>>;
const W = 'personal';
beforeEach(async () => {
  root = await realpath(
    await mkdtemp(path.join(os.tmpdir(), 'finance-surface-'))
  );
  store = await createFinanceStore(root);
});
afterEach(async () => {
  await expectSplitRoundTrip(root);
  store.close();
  await rm(root, { recursive: true, force: true });
});
const newAccount = (name: string, currency = 'TWD') =>
  store.createAccount(W, { id: randomUUID(), name, currency, opening: '0' });

it('keeps the module exports', () => {
  expect(Object.keys(financeStore).sort()).toEqual([
    'CURRENCIES',
    'FINANCE_SCHEMA_VERSION',
    'RATE_SOURCE',
    'createFinanceStore',
    'financeMonth',
    'moneyMinor',
  ]);
  expect(financeStore.FINANCE_SCHEMA_VERSION).toBe(17);
  expect(financeStore.financeMonth('2026-11')).toBe('2026-11');
  expect(() => financeStore.financeMonth('2026-13')).toThrow(
    '月份格式必須為 YYYY-MM'
  );
  expect(financeStore.CURRENCIES).toMatchObject({ TWD: 2, USD: 2, JPY: 0 });
});

it('keeps the store methods', () => {
  expect(Object.keys(store)).toEqual([
    'syncCandidates',
    'historyNeeds',
    'savePrices',
    'createAccount',
    'updateAccount',
    'deleteAccount',
    'createCategory',
    'updateCategory',
    'deleteCategory',
    'createTransaction',
    'updateTransaction',
    'setStatus',
    'setDeleted',
    'entry',
    'query',
    'overview',
    'setBudget',
    'deleteBudget',
    'budgetReport',
    'reports',
    'review',
    'setBaseCurrency',
    'reconcileSummary',
    'previewImport',
    'createRule',
    'deleteRule',
    'applyRules',
    'goals',
    'createGoal',
    'updateGoal',
    'deleteGoal',
    'payees',
    'renamePayee',
    'tags',
    'renameTag',
    'addReceipt',
    'removeReceipt',
    'receiptIn',
    'accountLogo',
    'commitImport',
    'undoImport',
    'importList',
    'finishReconcile',
    'createTrade',
    'deleteTrade',
    'setPrice',
    'investments',
    'performance',
    'priceHistory',
    'setRate',
    'deleteRate',
    'rateList',
    'fetchRates',
    'createSchedule',
    'updateSchedule',
    'deleteSchedule',
    'schedules',
    'upcoming',
    'postOccurrence',
    'settleOccurrence',
    'reopenOccurrence',
    'calendar',
    'runSchedules',
    'snapshot',
    'exportData',
    'rebuild',
    'sourceFile',
    'addSymbol',
    'watchlist',
    'removeSymbol',
    'saveQuotes',
    'close',
    'backup',
  ]);
  expect(store.sourceFile).toBe(path.join(root, 'finance', 'ledger.json'));
});

it('deletes a rate and leaves the currency without one', () => {
  newAccount('美金帳戶', 'USD');
  store.setRate(W, { currency: 'USD', rate: '32.5', date: '2026-11-01' });
  store.setRate(W, { currency: 'USD', rate: '33', date: '2026-11-02' });
  expect(store.deleteRate(W, { currency: 'USD', date: '2026-11-02' })).toEqual({
    ok: true,
  });
  expect(store.rateList(W).rates.map((row) => row.rate)).toEqual(['32.5']);
  store.deleteRate(W, { currency: 'USD', date: '2026-11-01' });
  expect(store.rateList(W).rates).toEqual([]);
  // Without a rate, USD accounts are left out of the net worth.
  expect(store.overview(W).total).toMatchObject({ missing: ['USD'] });
  expect(() =>
    store.deleteRate(W, { currency: 'XXX', date: '2026-11-01' })
  ).toThrow('不支援的幣別');
});

it('lists the workspaces whose watchlist syncs', () => {
  expect(store.syncCandidates()).toEqual([]);
  store.addSymbol(W, '2330');
  store.addSymbol('blog', '0050');
  expect(
    store
      .syncCandidates()
      .sort((a, b) => a.workspace.localeCompare(b.workspace))
  ).toEqual([
    { workspace: 'blog', succeededAt: null, attemptedAt: null, demo: 0 },
    { workspace: W, succeededAt: null, attemptedAt: null, demo: 0 },
  ]);
  store.saveQuotes(W, [], 'down');
  const synced = store.syncCandidates().find((row) => row.workspace === W);
  expect(synced?.succeededAt).toBeNull();
  expect(synced?.attemptedAt).toEqual(expect.any(String));
  store.removeSymbol('blog', '0050');
  expect(store.syncCandidates().map((row) => row.workspace)).toEqual([W]);
  // GET /watchlist: active symbols only.
  expect(store.watchlist('blog')).toEqual([]);
  expect(store.watchlist(W)).toEqual([
    { symbol: '2330', name: '', priceMinor: null, tradeDate: null },
  ]);
});

it('adds and removes receipts per workspace', () => {
  const bank = newAccount('銀行');
  const tx = store.createTransaction(W, {
    id: randomUUID(),
    accountId: bank.id,
    kind: 'expense',
    amount: '100',
    date: '2026-11-06',
  });
  const file = `${'a'.repeat(64)}.png`;
  const added = store.addReceipt(W, {
    transactionId: tx.id,
    file,
    name: '',
    size: 3,
  });
  // An empty name falls back to the file name.
  expect(added.receipts).toMatchObject([{ file, name: file, size: 3 }]);
  expect(store.receiptIn(W, file)).toBe(true);
  expect(store.receiptIn('blog', file)).toBe(false);
  expect(store.removeReceipt(W, { transactionId: tx.id, file })).toEqual({
    used: false,
    usedHere: false,
  });
  expect(store.receiptIn(W, file)).toBe(false);
  expect(() =>
    store.removeReceipt('blog', { transactionId: tx.id, file })
  ).toThrow('找不到這個工作區的紀錄');
});

it('rebuilds the index from the source file', () => {
  const bank = newAccount('銀行');
  store.createTransaction(W, {
    id: randomUUID(),
    accountId: bank.id,
    kind: 'income',
    amount: '5',
    date: '2026-11-06',
  });
  expect(store.rebuild()).toEqual({
    source: store.sourceFile,
    accounts: 1,
    transactions: 1,
  });
  expect(store.overview(W).accounts[0].balance).toBe(500);
});
