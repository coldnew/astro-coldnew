import { randomUUID } from 'node:crypto';
import {
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  writeFile,
} from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import {
  FINANCE_SOURCE_VERSION,
  upgradeFinanceSource,
  validateFinanceSource,
} from './finance-source.mjs';
import { expectSplitRoundTrip } from './finance-split-roundtrip';
import { createFinanceStore } from './finance-store.mjs';

let root: string;
let store: Awaited<ReturnType<typeof createFinanceStore>>;
const W = 'personal';
beforeEach(async () => {
  root = await realpath(await mkdtemp(path.join(os.tmpdir(), 'finance-v2-')));
  store = await createFinanceStore(root);
});
afterEach(async () => {
  await expectSplitRoundTrip(root);
  store.close();
  await rm(root, { recursive: true, force: true });
});
const source = async () =>
  JSON.parse(await readFile(path.join(root, 'finance', 'ledger.json'), 'utf8'));
const newAccount = (name: string, extra = {}) =>
  store.createAccount(W, {
    id: randomUUID(),
    name,
    currency: 'TWD',
    opening: '1000',
    ...extra,
  });
const spend = (accountId: string, extra = {}) =>
  store.createTransaction(W, {
    id: randomUUID(),
    accountId,
    kind: 'expense',
    amount: '100',
    date: '2026-11-06',
    category: '飲食',
    ...extra,
  });

it('upgrades a v1 ledger: account types, used categories, statuses', async () => {
  store.close();
  const hash = 'a'.repeat(64);
  const v1 = {
    format: 'notes-finance',
    version: 1,
    accounts: [
      {
        id: randomUUID(),
        workspace: W,
        name: '錢包',
        currency: 'TWD',
        opening: 0,
      },
    ],
    transactions: [],
    postings: [],
    watchlist: [],
    marketSync: [],
  };
  const tx = {
    id: randomUUID(),
    workspace: W,
    kind: 'expense',
    date: '2026-11-01',
    payee: '早餐店',
    category: '飲食',
    memo: '',
    pageId: 'page-1',
    revision: 1,
    deleted: 0,
    requestHash: hash,
    createdAt: '2026-11-01T00:00:00.000Z',
  };
  const upgraded = upgradeFinanceSource({ ...v1, transactions: [tx] });
  expect(upgraded.version).toBe(FINANCE_SOURCE_VERSION);
  expect(upgraded.accounts[0]).toMatchObject({
    type: 'bank',
    archived: 0,
    creditLimit: 0,
    groupName: '',
  });
  expect(upgraded.transactions[0]).toMatchObject({
    status: 'uncleared',
    tags: '',
    updatedAt: tx.createdAt,
  });
  expect(upgraded.categories).toEqual([
    expect.objectContaining({ kind: 'expense', name: '飲食', parentId: null }),
  ]);
  // Stable: the same file upgrades to the same ids.
  expect(
    upgradeFinanceSource({ ...v1, transactions: [tx] }).categories[0].id
  ).toBe(upgraded.categories[0].id);
  // A v1 file on disk opens and is rewritten as v2 on the next write.
  await rm(path.join(root, 'data'), { recursive: true, force: true });
  await writeFile(
    path.join(root, 'finance', 'ledger.json'),
    `${JSON.stringify(v1, null, 2)}\n`
  );
  store = await createFinanceStore(root);
  expect(store.overview(W).accounts[0]).toMatchObject({
    name: '錢包',
    type: 'bank',
  });
  await newAccount('銀行');
  expect((await source()).version).toBe(FINANCE_SOURCE_VERSION);
});

it('accounts: types, rename, archive, order and safe deletion', async () => {
  const card = await newAccount('信用卡', { type: 'credit', opening: '-500' });
  expect(card).toMatchObject({ type: 'credit', opening: -50000, archived: 0 });
  expect(() => newAccount('壞的', { type: 'nope' })).toThrow('帳戶類型無效');
  const renamed = store.updateAccount(W, {
    id: card.id,
    name: '玉山卡',
    archived: true,
    sort: 9,
  });
  expect(renamed).toMatchObject({
    name: '玉山卡',
    archived: 1,
    sort: 9,
    currency: 'TWD',
  });
  expect(card.creditLimit).toBe(0);
  const limited = await newAccount('有額度的卡', {
    type: 'credit',
    creditLimit: '30000',
  });
  expect(limited.creditLimit).toBe(3000000);
  expect(
    store.updateAccount(W, { id: limited.id, creditLimit: '50000.5' })
      .creditLimit
  ).toBe(5000050);
  expect(() =>
    store.updateAccount(W, { id: limited.id, creditLimit: '-1' })
  ).toThrow('金額請使用正確的小數字串');
  expect(
    (await source()).accounts.find((row: any) => row.id === limited.id)
      .creditLimit
  ).toBe(5000050);
  // Named groups: kept in the source, trimmed, at most 40 characters.
  expect(card.groupName).toBe('');
  const broker = await newAccount('券商', {
    type: 'investment',
    groupName: ' 美股帳戶 ',
  });
  expect(broker.groupName).toBe('美股帳戶');
  expect(
    store.updateAccount(W, { id: broker.id, groupName: '' }).groupName
  ).toBe('');
  expect(() =>
    store.updateAccount(W, { id: broker.id, groupName: 'x'.repeat(41) })
  ).toThrow('帳戶群組格式無效');
  store.updateAccount(W, { id: broker.id, groupName: '台股' });
  expect(
    (await source()).accounts.find((row: any) => row.id === broker.id).groupName
  ).toBe('台股');
  store.deleteAccount(W, broker.id);
  store.deleteAccount(W, limited.id);
  spend(card.id);
  expect(() => store.deleteAccount(W, card.id)).toThrow('請改用封存');
  const empty = await newAccount('空帳戶');
  store.deleteAccount(W, empty.id);
  expect(store.overview(W).accounts.map((a) => a.name)).toEqual(['玉山卡']);
});

it('categories: sub-categories, rename rewrites transactions, delete moves them', async () => {
  const wallet = await newAccount('錢包');
  const food = store.createCategory(W, {
    id: randomUUID(),
    kind: 'expense',
    name: '飲食',
    icon: '🍜',
  });
  const lunch = store.createCategory(W, {
    id: randomUUID(),
    kind: 'expense',
    name: '午餐',
    parentId: food.id,
  });
  expect(() =>
    store.createCategory(W, {
      id: randomUUID(),
      kind: 'expense',
      name: '深',
      parentId: lunch.id,
    })
  ).toThrow('子分類只能建立在同類型的第一層分類下');
  const tx = spend(wallet.id, { category: '飲食/午餐' });
  store.updateCategory(W, { id: food.id, name: '餐飲' });
  expect(store.entry(W, tx.id).category).toBe('餐飲/午餐');
  expect(store.overview(W).categories.map((c) => c.path)).toEqual([
    '餐飲',
    '餐飲/午餐',
  ]);
  store.deleteCategory(W, { id: lunch.id, moveTo: '餐飲' });
  expect(store.entry(W, tx.id).category).toBe('餐飲');
  // The rewritten source still validates (hashes were recomputed).
  validateFinanceSource(await source());
});

it('edits transactions in place, with splits, statuses and tags', async () => {
  const wallet = await newAccount('錢包');
  const bank = await newAccount('銀行');
  const tx = spend(wallet.id, { tags: ['旅行', '日本', '旅行'] });
  expect(tx.tags).toBe('旅行,日本');
  const edited = store.updateTransaction(W, {
    id: tx.id,
    revision: tx.revision,
    amount: '250',
    accountId: bank.id,
    payee: '超市',
    status: 'cleared',
  });
  expect(edited).toMatchObject({
    amount: 25000,
    accountId: bank.id,
    payee: '超市',
    status: 'cleared',
    revision: 2,
    category: '飲食',
  });
  expect(() =>
    store.updateTransaction(W, { id: tx.id, revision: 1, memo: 'x' })
  ).toThrow('紀錄已變更');
  const split = store.updateTransaction(W, {
    id: tx.id,
    revision: 2,
    splits: [
      { category: '飲食', amount: '200' },
      { category: '日用品', amount: '50', memo: '紙巾' },
    ],
  });
  expect(split.category).toBe('');
  expect(split.splits.map((s: { amount: number }) => s.amount)).toEqual([
    20000, 5000,
  ]);
  expect(() =>
    store.updateTransaction(W, {
      id: tx.id,
      revision: 3,
      splits: [
        { category: '飲食', amount: '1' },
        { category: '日用品', amount: '2' },
      ],
    })
  ).toThrow('分割金額合計必須等於交易金額');
  // Choosing one category ends the split.
  const single = store.updateTransaction(W, {
    id: tx.id,
    revision: 3,
    category: '日用品',
  });
  expect(single).toMatchObject({ category: '日用品', splits: [] });
  // Balances follow the edit; the source validates after every change.
  const balances = Object.fromEntries(
    store.overview(W).accounts.map((a) => [a.name, a.balance])
  );
  expect(balances).toEqual({ 錢包: 100000, 銀行: 75000 });
  validateFinanceSource(await source());
  store.setStatus(W, { ids: [tx.id], status: 'reconciled' });
  expect(store.entry(W, tx.id).status).toBe('reconciled');
});

it('queries by period, account, category, tag and text with running balances', async () => {
  const wallet = await newAccount('錢包');
  const bank = await newAccount('銀行');
  spend(wallet.id, {
    date: '2026-10-31',
    category: '飲食/早餐',
    payee: '早餐店',
  });
  spend(wallet.id, { date: '2026-11-02', category: '交通', tags: '通勤' });
  store.createTransaction(W, {
    id: randomUUID(),
    kind: 'income',
    accountId: wallet.id,
    amount: '500',
    date: '2026-11-03',
    category: '薪資',
  });
  store.createTransaction(W, {
    id: randomUUID(),
    kind: 'transfer',
    accountId: wallet.id,
    toAccountId: bank.id,
    amount: '300',
    date: '2026-11-04',
  });
  const november = store.query(W, { from: '2026-11-01', to: '2026-11-30' });
  expect(november.entries.map((e: { kind: string }) => e.kind)).toEqual([
    'transfer',
    'income',
    'expense',
  ]);
  expect(store.query(W, { category: '飲食' }).entries).toHaveLength(1);
  expect(store.query(W, { tag: '通勤' }).entries).toHaveLength(1);
  expect(store.query(W, { text: '早餐' }).entries).toHaveLength(1);
  const ledger = store.query(W, { accountId: wallet.id });
  // Newest first; balance after each row (opening 1000).
  expect(ledger.entries.map((e: { balance: number }) => e.balance)).toEqual([
    100000 - 10000 - 10000 + 50000 - 30000,
    100000 - 10000 - 10000 + 50000,
    100000 - 10000 - 10000,
    100000 - 10000,
  ]);
  expect(store.query(W, { accountId: bank.id }).entries[0].balance).toBe(
    130000
  );
  const lists = store.overview(W);
  expect(lists.payees[0]).toMatchObject({
    payee: '早餐店',
    category: '飲食/早餐',
    accountId: wallet.id,
  });
  expect(lists.tags).toEqual(['通勤']);
  expect(
    lists.accounts.find((a: { name: string }) => a.name === '錢包')
  ).toMatchObject({ uncleared: 4 });
});

it('keeps v1 content hashes valid for untouched transactions', async () => {
  await mkdir(path.join(root, 'finance'), { recursive: true });
  const wallet = await newAccount('錢包');
  const tx = spend(wallet.id);
  // Same payload again: de-duplicated, not a second transaction.
  const again = store.createTransaction(W, {
    id: tx.id,
    accountId: wallet.id,
    kind: 'expense',
    amount: '100',
    date: '2026-11-06',
    category: '飲食',
  });
  expect(again.id).toBe(tx.id);
  expect(store.query(W).entries).toHaveLength(1);
});

it('categories used by transactions are created as rows', async () => {
  const wallet = await newAccount('錢包');
  spend(wallet.id, { category: '旅遊/住宿' });
  spend(wallet.id, {
    category: undefined,
    amount: '30',
    splits: [
      { category: '飲食', amount: '10' },
      { category: '旅遊/交通', amount: '20' },
    ],
  });
  expect(
    store
      .overview(W)
      .categories.map((c: { path: string }) => c.path)
      .sort()
  ).toEqual(['旅遊', '旅遊/交通', '旅遊/住宿', '飲食'].sort());
});

it('budgets: defaults, month overrides, rollover, sub-categories, splits and unbudgeted spending', async () => {
  const wallet = await newAccount('錢包', { opening: '100000' });
  const at = (date: string, amount: string, category = '飲食', extra = {}) =>
    spend(wallet.id, { date, amount, category, ...extra });
  store.setBudget(W, {
    category: '飲食',
    amount: '5000',
    rollover: true,
    since: '2026-09',
  });
  store.setBudget(W, { category: '', amount: '20000', since: '2026-09' });
  at('2026-09-10', '3000');
  at('2026-10-10', '6000', '飲食/午餐');
  at('2026-11-02', '600', '飲食/早餐');
  at('2026-11-03', '1000', undefined, {
    category: undefined,
    splits: [
      { category: '飲食', amount: '400' },
      { category: '交通', amount: '600' },
    ],
  });
  at('2026-11-04', '250', '娛樂');
  // November only: a smaller amount.
  store.setBudget(W, { category: '飲食', month: '2026-11', amount: '4000' });
  const report = store.budgetReport(W, '2026-11', 'TWD');
  const food = report.lines.find(
    (line: { category: string }) => line.category === '飲食'
  );
  // carry = (5000 - 3000) + (5000 - 6000) = 1000; spent = 600 + 400.
  expect(food).toMatchObject({
    amount: 400000,
    carry: 100000,
    available: 500000,
    spent: 100000,
    remaining: 400000,
    rollover: 1,
    override: true,
  });
  const all = report.lines.find(
    (line: { category: string }) => line.category === ''
  );
  expect(all).toMatchObject({ amount: 2000000, spent: 185000, carry: 0 });
  expect(report.unbudgeted).toEqual([
    { category: '交通', spent: 60000 },
    { category: '娛樂', spent: 25000 },
  ]);
  // Before the budget began there is no line; editing keeps one row per key.
  expect(
    store
      .budgetReport(W, '2026-08', 'TWD')
      .lines.map((l: { category: string }) => l.category)
  ).toEqual([]);
  store.setBudget(W, { category: '飲食', amount: '5500', since: '2026-12' });
  const after = store
    .budgetReport(W, '2026-12', 'TWD')
    .lines.find((line: { category: string }) => line.category === '飲食');
  // Dec: 5500 + carry (2000 - 1000 + 4000 - 1000 = 4000).
  expect(after).toMatchObject({ amount: 550000, carry: 400000 });
  store.deleteBudget(W, food.id);
  expect(
    store
      .budgetReport(W, '2026-11', 'TWD')
      .lines.find((l: { category: string }) => l.category === '飲食')?.amount
  ).toBe(500000);
  validateFinanceSource(await source());
});

it('schedules: month-end dates, upcoming and overdue, record once, skip, link, reopen, auto-post', async () => {
  const wallet = await newAccount('錢包', { opening: '100000' });
  const bank = await newAccount('銀行', { opening: '0' });
  const rent = store.createSchedule(W, {
    id: randomUUID(),
    kind: 'expense',
    payee: '房租',
    category: '居住',
    accountId: wallet.id,
    amount: '15000',
    frequency: 'month',
    interval: 1,
    startDate: '2026-01-31',
  });
  // The 31st falls on each month's last day.
  const list = store.upcoming(W, { days: 60, on: '2026-03-15' });
  expect(
    list
      .filter((i: { scheduleId: string }) => i.scheduleId === rent.id)
      .map((i: { date: string; status: string }) => [i.date, i.status])
  ).toEqual([
    ['2026-01-31', 'overdue'],
    ['2026-02-28', 'overdue'],
    ['2026-03-31', 'upcoming'],
    ['2026-04-30', 'upcoming'],
  ]);
  // Record January (dated on its due day), never twice.
  const jan = store.postOccurrence(
    W,
    { scheduleId: rent.id, date: '2026-01-31' },
    '2026-03-15'
  );
  expect(jan).toMatchObject({
    date: '2026-01-31',
    amount: 1500000,
    payee: '房租',
    category: '居住',
  });
  expect(() =>
    store.postOccurrence(
      W,
      { scheduleId: rent.id, date: '2026-01-31' },
      '2026-03-15'
    )
  ).toThrow('已經記錄或略過');
  expect(() =>
    store.postOccurrence(
      W,
      { scheduleId: rent.id, date: '2026-02-27' },
      '2026-03-15'
    )
  ).toThrow('不是排程的到期日');
  // February was paid by a transaction recorded by hand: link it, no duplicate.
  const manual = spend(wallet.id, {
    date: '2026-03-01',
    amount: '15000',
    category: '居住',
    payee: '房東',
  });
  store.settleOccurrence(W, {
    scheduleId: rent.id,
    date: '2026-02-28',
    transactionId: manual.id,
  });
  expect(() =>
    store.settleOccurrence(W, {
      scheduleId: rent.id,
      date: '2026-03-31',
      transactionId: manual.id,
    })
  ).toThrow('已經對應到另一期');
  // Skip March, then reopen it.
  store.settleOccurrence(W, { scheduleId: rent.id, date: '2026-03-31' });
  expect(store.upcoming(W, { days: 20, on: '2026-03-15' }).length).toBe(0);
  store.reopenOccurrence(W, { scheduleId: rent.id, date: '2026-03-31' });
  expect(
    store
      .upcoming(W, { days: 20, on: '2026-03-15' })
      .map((i: { date: string }) => i.date)
  ).toEqual(['2026-03-31']);
  // An auto-post salary every two weeks into the bank, ending in March.
  const salary = store.createSchedule(W, {
    id: randomUUID(),
    kind: 'income',
    payee: '公司',
    category: '薪資',
    accountId: bank.id,
    amount: '30000',
    frequency: 'week',
    interval: 2,
    startDate: '2026-03-02',
    endDate: '2026-03-31',
    autoPost: true,
  });
  expect(store.runSchedules(W, '2026-03-20')).toEqual({ posted: 2 });
  expect(store.runSchedules(W, '2026-03-20')).toEqual({ posted: 0 });
  expect(
    store
      .query(W, { accountId: bank.id })
      .entries.map((e: { date: string }) => e.date)
  ).toEqual(['2026-03-16', '2026-03-02']);
  const listed = store
    .schedules(W)
    .find((row: { id: string }) => row.id === salary.id);
  expect(listed).toMatchObject({ next: '2026-03-30', recorded: 2 });
  store.updateSchedule(W, { id: salary.id, active: false });
  expect(
    store
      .upcoming(W, { days: 30, on: '2026-03-20' })
      .some((i: { scheduleId: string }) => i.scheduleId === salary.id)
  ).toBe(false);
  store.deleteSchedule(W, rent.id);
  expect(store.entry(W, jan.id).payee).toBe('房租');
  validateFinanceSource(await source());
});

it('reports: cash flow by month, categories with sub-categories, payees and net worth', async () => {
  const wallet = await newAccount('錢包', { opening: '1000' });
  const card = await newAccount('卡', { type: 'credit', opening: '0' });
  spend(wallet.id, {
    date: '2026-09-05',
    amount: '100',
    category: '飲食/午餐',
    payee: '麵店',
  });
  spend(card.id, {
    date: '2026-10-05',
    amount: '300',
    category: '飲食/晚餐',
    payee: '餐廳',
  });
  spend(wallet.id, { date: '2026-10-06', amount: '50', category: '交通' });
  spend(wallet.id, {
    date: '2026-10-07',
    amount: '100',
    category: undefined,
    payee: '麵店',
    splits: [
      { category: '飲食/午餐', amount: '60' },
      { category: '日用品', amount: '40' },
    ],
  });
  store.createTransaction(W, {
    id: randomUUID(),
    kind: 'income',
    accountId: wallet.id,
    amount: '2000',
    date: '2026-10-25',
    category: '薪資',
  });
  store.createTransaction(W, {
    id: randomUUID(),
    kind: 'transfer',
    accountId: wallet.id,
    toAccountId: card.id,
    amount: '300',
    date: '2026-10-26',
  });
  const report = store.reports(W, {
    from: '2026-09',
    to: '2026-10',
    currency: 'TWD',
  });
  expect(report.months).toEqual([
    { month: '2026-09', income: 0, expense: 10000 },
    { month: '2026-10', income: 200000, expense: 45000 },
  ]);
  expect(report.expense[0]).toEqual({
    category: '飲食',
    amount: 46000,
    children: [
      { category: '晚餐', amount: 30000 },
      { category: '午餐', amount: 16000 },
    ],
  });
  expect(report.expense.map((c: { category: string }) => c.category)).toEqual([
    '飲食',
    '交通',
    '日用品',
  ]);
  expect(report.payees[0]).toMatchObject({
    payee: '餐廳',
    amount: 30000,
    count: 1,
  });
  expect(
    report.payees.find((p: { payee: string }) => p.payee === '麵店')
  ).toMatchObject({ amount: 20000, count: 2 });
  // 付款方式: what each account paid; income and transfers do not count.
  expect(report.accounts).toEqual([
    { accountId: card.id, amount: 30000, count: 1 },
    { accountId: wallet.id, amount: 25000, count: 3 },
  ]);
  // Month-end net worth: the card is a liability; the transfer pays it off.
  expect(report.netWorth).toEqual([
    { month: '2026-09', assets: 90000, liabilities: 0, net: 90000 },
    {
      month: '2026-10',
      assets: 90000 - 5000 - 10000 + 200000 - 30000,
      liabilities: 0,
      net: 245000,
    },
  ]);
  expect(() => store.reports(W, { from: '2026-10', to: '2026-09' })).toThrow(
    '開始月份不可晚於結束月份'
  );
  // Ranges longer than the monthly table were cut short, so a row past
  // the 240th month had no flow and the report failed with a TypeError.
  expect(() => store.reports(W, { from: '2000-01', to: '2026-12' })).toThrow(
    '報表範圍最多 240 個月'
  );
  expect(
    store.reports(W, { from: '2007-01', to: '2026-12' }).months
  ).toHaveLength(240);
});

it('currencies: more ISO currencies, cross-currency transfers, base currency and converted net worth', async () => {
  const twd = await newAccount('台幣', { opening: '30000' });
  const usd = store.createAccount(W, {
    id: randomUUID(),
    name: '美金',
    currency: 'USD',
    opening: '100',
  });
  const yen = store.createAccount(W, {
    id: randomUUID(),
    name: '日圓',
    currency: 'JPY',
    opening: '10000',
  });
  const eur = store.createAccount(W, {
    id: randomUUID(),
    name: '歐元',
    currency: 'EUR',
    opening: '50',
  });
  expect(() =>
    store.createAccount(W, { id: randomUUID(), name: '壞', currency: 'XYZ' })
  ).toThrow('不支援的幣別');
  // TWD 3,150 out, USD 100 in.
  const move = store.createTransaction(W, {
    id: randomUUID(),
    kind: 'transfer',
    accountId: twd.id,
    toAccountId: usd.id,
    amount: '3150',
    toAmount: '100',
    date: '2026-11-05',
  });
  expect(move).toMatchObject({
    amount: 315000,
    currency: 'TWD',
    toAmount: 10000,
    toCurrency: 'USD',
  });
  expect(() =>
    store.createTransaction(W, {
      id: randomUUID(),
      kind: 'transfer',
      accountId: twd.id,
      toAccountId: usd.id,
      amount: '1',
      date: '2026-11-05',
    })
  ).toThrow('金額請使用正確的小數字串');
  const edited = store.updateTransaction(W, {
    id: move.id,
    revision: 1,
    toAmount: '101',
  });
  expect(edited.toAmount).toBe(10100);
  // Rates into TWD; JPY has none yet.
  store.setRate(W, { currency: 'USD', rate: '31.5', date: '2026-11-01' });
  store.setRate(W, { currency: 'USD', rate: '32', date: '2099-01-01' });
  store.setRate(W, { currency: 'EUR', rate: '34.25', date: '2026-11-01' });
  expect(() => store.setRate(W, { currency: 'TWD', rate: '1' })).toThrow(
    '主幣別不需要匯率'
  );
  expect(() => store.setRate(W, { currency: 'USD', rate: '-1' })).toThrow(
    '匯率請輸入'
  );
  const view = store.overview(W);
  expect(view.baseCurrency).toBe('TWD');
  // TWD 26,850 + USD 201 × 31.5 + EUR 50 × 34.25 (future rate ignored).
  expect(view.total).toEqual({
    assets:
      2685000 + Math.round(201 * 31.5 * 100) + Math.round(50 * 34.25 * 100),
    liabilities: 0,
    net: 2685000 + Math.round(201 * 31.5 * 100) + Math.round(50 * 34.25 * 100),
    missing: ['JPY'],
  });
  void yen;
  void eur;
  store.setBaseCurrency(W, 'USD');
  expect(store.overview(W).total.missing.sort()).toEqual(['EUR', 'JPY', 'TWD']);
  validateFinanceSource(await source());
});

it('fetches rates for the base currency and stores their inverse', async () => {
  const requests: string[] = [];
  const fake = async (url: string) => {
    requests.push(url);
    return new Response(
      JSON.stringify({
        result: 'success',
        base_code: 'TWD',
        rates: { TWD: 1, USD: 0.03125, JPY: 4.8 },
      }),
      { headers: { 'content-type': 'application/json' } }
    );
  };
  const result = await store.fetchRates(W, {
    fetchImpl: fake as never,
    currencies: ['USD', 'JPY', 'TWD'],
  });
  expect(result).toEqual({ saved: 2, currencies: ['USD', 'JPY'] });
  expect(requests).toEqual(['https://open.er-api.com/v6/latest/TWD']);
  const rates = store
    .rateList(W)
    .rates.map((r: { currency: string; rate: string; source: string }) => [
      r.currency,
      r.rate,
      r.source,
    ]);
  expect(rates).toEqual([
    ['JPY', '0.20833333', 'ExchangeRate-API'],
    ['USD', '32', 'ExchangeRate-API'],
  ]);
  await expect(
    store.fetchRates(W, {
      fetchImpl: (async () => new Response('{}', { status: 500 })) as never,
      currencies: ['USD'],
    })
  ).rejects.toThrow('無法取得匯率');
});

it('investments: average cost, realized gain, dividends, splits, prices and net worth', async () => {
  const broker = await newAccount('證券', {
    type: 'investment',
    opening: '20000',
  });
  const trade = (extra: Record<string, unknown>) =>
    store.createTrade(W, {
      id: randomUUID(),
      accountId: broker.id,
      symbol: '2330',
      name: '台積電',
      ...extra,
    });
  trade({
    kind: 'buy',
    date: '2026-01-05',
    quantity: '10',
    price: '600',
    fee: '20',
  });
  trade({ kind: 'buy', date: '2026-02-05', quantity: '10', price: '700' });
  expect(() =>
    trade({ kind: 'sell', date: '2026-02-06', quantity: '25', price: '800' })
  ).toThrow('賣出數量超過持有數量');
  trade({
    kind: 'sell',
    date: '2026-03-05',
    quantity: '5',
    price: '800',
    fee: '10',
  });
  const dividend = trade({
    kind: 'dividend',
    date: '2026-04-05',
    amount: '50',
  });
  trade({ kind: 'split', date: '2026-05-01', quantity: '2' });
  store.setPrice(W, { symbol: '2330', price: '360', date: '2026-05-02' });
  const [holding] = store.investments(W, broker.id).holdings;
  // cost 6020 + 7000 = 13020; selling 5 of 20 takes 3255; split doubles shares.
  expect(holding).toMatchObject({
    symbol: '2330',
    name: '台積電',
    quantity: '30',
    cost: 976500,
    average: '325.5',
    price: '360',
    priceSource: '手動',
    value: 1080000,
    unrealized: 103500,
    realized: 400000 - 1000 - 325500,
    dividends: 5000,
  });
  // Cash: 20000 - 6020 - 7000 + 3990 + 50; net worth adds the holdings.
  const view = store.overview(W);
  expect(view.accounts[0]).toMatchObject({
    balance: 1102000,
    invested: 1080000,
  });
  expect(view.total.assets).toBe(1102000 + 1080000);
  // Trades are not income or expense; the dividend is income.
  const report = store.reports(W, {
    from: '2026-01',
    to: '2026-05',
    currency: 'TWD',
  });
  expect(
    report.months.map((m: { income: number; expense: number }) => [
      m.income,
      m.expense,
    ])
  ).toEqual([
    [0, 0],
    [0, 0],
    [0, 0],
    [5000, 0],
    [0, 0],
  ]);
  expect(report.netWorth.at(-1).net).toBe(1102000 + 1080000);
  // Trade transactions are changed only through the trades.
  const cash = store
    .query(W, { accountId: broker.id })
    .entries.find((e: { kind: string }) => e.kind === 'trade');
  expect(() =>
    store.updateTransaction(W, {
      id: cash.id,
      revision: cash.revision,
      memo: 'x',
    })
  ).toThrow('請在「投資」修改');
  expect(() =>
    store.setDeleted(W, { id: cash.id, revision: cash.revision, deleted: true })
  ).toThrow('請在「投資」刪除');
  store.deleteTrade(W, dividend.id);
  expect(store.overview(W).accounts[0].balance).toBe(1097000);
  validateFinanceSource(await source());
});

it('reconciles an account against a statement and locks what was confirmed', async () => {
  const bank = await newAccount('銀行', { opening: '1000' });
  const a = spend(bank.id, { date: '2026-10-02', amount: '100' });
  const b = spend(bank.id, { date: '2026-10-05', amount: '50' });
  spend(bank.id, { date: '2026-10-20', amount: '30' });
  spend(bank.id, { date: '2026-11-02', amount: '999' });
  let summary = store.reconcileSummary(W, bank.id, '2026-10-31');
  expect(summary.cleared).toBe(100000);
  expect(summary.entries.map((e: { amount: number }) => e.amount)).toEqual([
    10000, 5000, 3000,
  ]);
  store.setStatus(W, { ids: [a.id, b.id], status: 'cleared' });
  summary = store.reconcileSummary(W, bank.id, '2026-10-31');
  expect(summary.cleared).toBe(85000);
  expect(() =>
    store.finishReconcile(W, {
      accountId: bank.id,
      date: '2026-10-31',
      balance: '820',
    })
  ).toThrow('不一致');
  expect(
    store.finishReconcile(W, {
      accountId: bank.id,
      date: '2026-10-31',
      balance: '850',
    })
  ).toEqual({ reconciled: 2 });
  summary = store.reconcileSummary(W, bank.id, '2026-10-31');
  expect(summary.entries).toHaveLength(1);
  expect(summary.history[0]).toMatchObject({
    date: '2026-10-31',
    balance: 85000,
  });
  // Confirmed amounts are locked; notes and categories are not.
  const locked = store.entry(W, a.id);
  expect(() =>
    store.updateTransaction(W, {
      id: a.id,
      revision: locked.revision,
      amount: '101',
    })
  ).toThrow('已核對的交易');
  const noted = store.updateTransaction(W, {
    id: a.id,
    revision: locked.revision,
    memo: '早餐',
    amount: '100',
    date: '2026-10-02',
  });
  expect(noted).toMatchObject({ memo: '早餐', status: 'reconciled' });
  // Un-reconciling (back to cleared) allows the change.
  expect(
    store.updateTransaction(W, {
      id: a.id,
      revision: noted.revision,
      status: 'cleared',
      amount: '101',
    }).amount
  ).toBe(10100);
  validateFinanceSource(await source());
});

it('rules categorize imports and existing uncategorized transactions', async () => {
  const wallet = await newAccount('錢包');
  store.createRule(W, { keyword: '全聯', category: '飲食/超市' });
  store.createRule(W, {
    keyword: '台電',
    category: '帳單/電費',
    kind: 'expense',
  });
  expect(() => store.createRule(W, { keyword: '', category: 'x' })).toThrow(
    '請填寫關鍵字與分類'
  );
  const old = spend(wallet.id, { payee: '全聯 中山店', category: '未分類' });
  const kept = spend(wallet.id, { payee: '全聯', category: '日用品' });
  const refund = store.createTransaction(W, {
    id: randomUUID(),
    kind: 'income',
    accountId: wallet.id,
    amount: '10',
    date: '2026-11-06',
    payee: '台電退費',
    category: '未分類',
  });
  expect(store.applyRules(W)).toEqual({ updated: 1 });
  expect(store.entry(W, old.id).category).toBe('飲食/超市');
  expect(store.entry(W, kept.id).category).toBe('日用品');
  // Kind-specific rules leave the other kind alone.
  expect(store.entry(W, refund.id).category).toBe('未分類');
  expect(
    store.overview(W).rules.map((r: { keyword: string }) => r.keyword)
  ).toEqual(['全聯', '台電']);
  const result = store.commitImport(W, {
    accountId: wallet.id,
    rows: [
      {
        line: 1,
        date: '2026-11-07',
        kind: 'expense',
        amount: '1500',
        payee: '台電公司',
        category: '',
        memo: '',
        tags: '',
        error: '',
      },
    ],
  });
  const imported = store.query(W, { text: '台電公司' }).entries[0];
  expect(result.imported).toBe(1);
  expect(imported.category).toBe('帳單/電費');
  const [rule] = store.overview(W).rules;
  store.deleteRule(W, rule.id);
  expect(store.overview(W).rules).toHaveLength(1);
  validateFinanceSource(await source());
});

it('goals: progress from a linked account or by hand, kept in the ledger', async () => {
  const savings = await newAccount('旅遊基金', { type: 'savings' });
  const linked = store.createGoal(W, {
    name: '日本旅行',
    target: '60000',
    targetDate: '2027-06-30',
    accountId: savings.id,
  });
  expect(linked).toMatchObject({
    currency: 'TWD',
    target: 6000000,
    accountId: savings.id,
    saved: 0,
    progress: 100000,
  });
  spend(savings.id, { amount: '400' });
  const manual = store.createGoal(W, {
    name: '緊急預備金',
    target: '100',
    currency: 'USD',
    saved: '25.5',
  });
  expect(manual).toMatchObject({
    currency: 'USD',
    saved: 2550,
    progress: 2550,
  });
  // Dated goals first; the account balance after spending is the progress.
  expect(store.goals(W).map((g) => [g.name, g.progress])).toEqual([
    ['日本旅行', 60000],
    ['緊急預備金', 2550],
  ]);
  expect(
    store.updateGoal(W, { id: manual.id, saved: '40', targetDate: '' })
  ).toMatchObject({ saved: 4000, targetDate: '' });
  expect(() =>
    store.updateGoal(W, { id: manual.id, accountId: savings.id })
  ).toThrow('帳戶幣別與目標不同');
  expect(() => store.createGoal(W, { name: '零', target: '0' })).toThrow(
    '目標金額必須大於 0'
  );
  expect(() =>
    store.createGoal(W, { name: '日期', target: '1', targetDate: '2027-02-30' })
  ).toThrow('日期無效');
  expect((await source()).goals.map((g: any) => g.name).sort()).toEqual([
    '日本旅行',
    '緊急預備金',
  ]);
  // Deleting the linked account keeps the goal, unlinked.
  const spare = await newAccount('備用');
  const onSpare = store.createGoal(W, {
    name: '備用目標',
    target: '10',
    accountId: spare.id,
  });
  store.deleteAccount(W, spare.id);
  expect(store.goals(W).find((g) => g.id === onSpare.id)).toMatchObject({
    accountId: null,
    progress: 0,
  });
  store.deleteGoal(W, onSpare.id);
  expect(store.goals(W)).toHaveLength(2);
  // The index rebuilds from the ledger with the same goals.
  store.close();
  store = await createFinanceStore(root);
  store.rebuild();
  expect(store.goals(W).map((g) => g.name)).toEqual(['日本旅行', '緊急預備金']);
});

it('calendar: a month of paid, skipped, overdue and upcoming occurrences', async () => {
  const wallet = await newAccount('錢包', { opening: '100000' });
  const weekly = store.createSchedule(W, {
    id: randomUUID(),
    kind: 'expense',
    payee: '健身房',
    category: '運動',
    accountId: wallet.id,
    amount: '500',
    frequency: 'week',
    interval: 1,
    startDate: '2026-03-02',
  });
  const gym = (date: string) => ({ scheduleId: weekly.id, date });
  store.postOccurrence(W, gym('2026-03-02'), '2026-03-15');
  // Paid with an existing transaction of a different amount.
  const manual = spend(wallet.id, { amount: '450', date: '2026-03-09' });
  store.settleOccurrence(W, { ...gym('2026-03-09'), transactionId: manual.id });
  store.settleOccurrence(W, gym('2026-03-16'));
  const month = store.calendar(W, '2026-03', '2026-03-23');
  expect(
    month.map((i: any) => [
      i.date,
      i.status,
      i.amount,
      Boolean(i.transactionId),
    ])
  ).toEqual([
    ['2026-03-02', 'paid', 50000, true],
    ['2026-03-09', 'paid', 45000, true],
    ['2026-03-16', 'skipped', 50000, false],
    ['2026-03-23', 'due', 50000, false],
    ['2026-03-30', 'upcoming', 50000, false],
  ]);
  // A paused schedule keeps its history but no open occurrences.
  store.updateSchedule(W, { id: weekly.id, active: false });
  expect(
    store.calendar(W, '2026-03', '2026-03-23').map((i: any) => i.status)
  ).toEqual(['paid', 'paid', 'skipped']);
  expect(store.calendar(W, '2026-04', '2026-03-23')).toEqual([]);
  expect(() => store.calendar(W, '2026-13')).toThrow('月份格式必須為 YYYY-MM');
});

it('payees: usage and totals, rename and merge everywhere', async () => {
  const wallet = await newAccount('錢包', { opening: '10000' });
  const usd = await newAccount('美金', { currency: 'USD', opening: '100' });
  spend(wallet.id, { payee: '7-11', amount: '50', date: '2026-11-01' });
  spend(wallet.id, { payee: '7-11', amount: '30', date: '2026-11-03' });
  spend(wallet.id, { payee: '7-ELEVEN', amount: '20', date: '2026-11-02' });
  spend(usd.id, { payee: '7-ELEVEN', amount: '1.5', date: '2026-11-04' });
  store.createTransaction(W, {
    id: randomUUID(),
    accountId: wallet.id,
    kind: 'income',
    amount: '5',
    date: '2026-11-05',
    payee: '7-11',
    category: '退款',
  });
  const removed = spend(wallet.id, { payee: '7-11', amount: '1' });
  store.setDeleted(W, { id: removed.id, revision: 1, deleted: true });
  store.createSchedule(W, {
    id: randomUUID(),
    kind: 'expense',
    payee: '7-11',
    category: '飲食',
    accountId: wallet.id,
    amount: '10',
    frequency: 'month',
    interval: 1,
    startDate: '2026-12-01',
  });
  expect(store.payees(W)).toEqual([
    {
      payee: '7-11',
      uses: 3,
      last: '2026-11-05',
      totals: [{ currency: 'TWD', expense: 8000, income: 500 }],
    },
    {
      payee: '7-ELEVEN',
      uses: 2,
      last: '2026-11-04',
      totals: [
        { currency: 'TWD', expense: 2000, income: 0 },
        { currency: 'USD', expense: 150, income: 0 },
      ],
    },
  ]);
  // Deleted transactions are renamed too, so restoring keeps the new name.
  expect(store.renamePayee(W, { from: '7-11', to: '7-ELEVEN' })).toEqual({
    updated: 4,
    schedules: 1,
    merged: true,
  });
  expect(store.payees(W).map((p) => [p.payee, p.uses])).toEqual([
    ['7-ELEVEN', 5],
  ]);
  expect(store.schedules(W)[0].payee).toBe('7-ELEVEN');
  expect(
    (await source()).transactions.filter((t: any) => t.payee === '7-11')
  ).toEqual([]);
  expect(() => store.renamePayee(W, { from: '7-11', to: 'x' })).toThrow(
    '找不到這個付款對象'
  );
  expect(() =>
    store.renamePayee(W, { from: '7-ELEVEN', to: '7-ELEVEN' })
  ).toThrow('新名稱與原本相同');
  expect(() => store.renamePayee(W, { from: '7-ELEVEN', to: ' ' })).toThrow(
    '請填寫付款對象與新名稱'
  );
});

it('investments: month-end performance from trades and price history', async () => {
  const broker = await newAccount('證券', {
    type: 'investment',
    opening: '100000',
  });
  const trade = (extra: Record<string, unknown>) =>
    store.createTrade(W, {
      id: randomUUID(),
      accountId: broker.id,
      symbol: '0050',
      name: '元大台灣50',
      ...extra,
    });
  trade({
    kind: 'buy',
    date: '2026-01-10',
    quantity: '100',
    price: '100',
    fee: '0',
  });
  store.setPrice(W, { symbol: '0050', price: '110', date: '2026-01-31' });
  trade({
    kind: 'sell',
    date: '2026-02-10',
    quantity: '50',
    price: '120',
    fee: '0',
  });
  store.setPrice(W, { symbol: '0050', price: '130', date: '2026-03-01' });
  const { points } = store.performance(W, 4, '', '2026-03-15');
  expect(points.map((p) => p.date)).toEqual([
    '2025-12-31',
    '2026-01-31',
    '2026-02-28',
    '2026-03-15',
  ]);
  expect(points[0].currencies).toEqual([]);
  // Bought 100 at 100, priced 110 at the end of January.
  expect(points[1].currencies).toEqual([
    { currency: 'TWD', value: 1100000, cost: 1000000, income: 0 },
  ]);
  // Sold 50 at 120: half the cost goes, 1000 realized; the sale price is
  // the latest price until March's.
  expect(points[2].currencies).toEqual([
    { currency: 'TWD', value: 600000, cost: 500000, income: 100000 },
  ]);
  expect(points[3].currencies).toEqual([
    { currency: 'TWD', value: 650000, cost: 500000, income: 100000 },
  ]);
  expect(store.performance(W, 'x', '', '2026-03-15').points).toHaveLength(12);
  expect(store.performance(W, 999, '', '2026-03-15').points).toHaveLength(120);
  // Another account has nothing in it.
  const other = await newAccount('另一個證券', { type: 'investment' });
  expect(
    store
      .performance(W, 2, other.id, '2026-03-15')
      .points.map((p) => p.currencies)
  ).toEqual([[], []]);
});

it('investments: chart ranges with the account cash, and price history', async () => {
  const broker = await newAccount('券商範圍', {
    type: 'investment',
    opening: '100000',
  });
  store.createTrade(W, {
    id: randomUUID(),
    accountId: broker.id,
    symbol: '2330',
    name: '台積電',
    kind: 'buy',
    date: '2026-03-10',
    quantity: '10',
    price: '1000',
    fee: '0',
  });
  for (const [date, price] of [
    ['2026-03-10', '1000'],
    ['2026-03-11', '1010'],
    ['2026-03-12', '990'],
  ])
    store.setPrice(W, { symbol: '2330', price, date });
  const week = store.performance(W, 0, broker.id, '2026-03-12', '1w').points;
  expect(week.map((p) => p.date)).toEqual([
    '2026-03-05',
    '2026-03-06',
    '2026-03-07',
    '2026-03-08',
    '2026-03-09',
    '2026-03-10',
    '2026-03-11',
    '2026-03-12',
  ]);
  // Before the buy: all cash. After: 10,000 of cash went into shares.
  expect(week[0]).toMatchObject({ cash: 10000000, currencies: [] });
  expect(week.at(-1)).toMatchObject({
    cash: 9000000,
    currencies: [{ currency: 'TWD', value: 990000, cost: 1000000 }],
  });
  const lengths = Object.fromEntries(
    ['1m', '3m', '6m', '1y', '2y', '5y'].map((range) => [
      range,
      store.performance(W, 0, broker.id, '2026-03-12', range).points.length,
    ])
  );
  expect(lengths).toEqual({
    '1m': 31,
    '3m': 14,
    '6m': 27,
    '1y': 53,
    '2y': 25,
    '5y': 61,
  });
  // Without an account there is no single cash figure.
  expect(
    store.performance(W, 0, '', '2026-03-12', '1w').points[0]
  ).not.toHaveProperty('cash');
  expect(() => store.performance(W, 0, broker.id, '2026-03-12', '10y')).toThrow(
    '期間只能是'
  );
  expect(store.priceHistory(W, '2330,0050', 2)).toMatchObject({
    2330: [
      { date: '2026-03-11', price: '1010' },
      { date: '2026-03-12', price: '990' },
    ],
    '0050': [],
  });
});

it('investments: a price from before a split is per old share', async () => {
  const broker = await newAccount('證券', {
    type: 'investment',
    opening: '100000',
  });
  const trade = (extra: Record<string, unknown>) =>
    store.createTrade(W, {
      id: randomUUID(),
      accountId: broker.id,
      symbol: '2330',
      ...extra,
    });
  trade({
    kind: 'buy',
    date: '2026-01-05',
    quantity: '10',
    price: '600',
    fee: '0',
  });
  store.setPrice(W, { symbol: '2330', price: '640', date: '2026-01-31' });
  trade({ kind: 'split', date: '2026-02-10', quantity: '2' });
  // Only prices from before the split: 640 per old share is 320 now.
  const [holding] = store.investments(W, broker.id).holdings;
  expect(holding).toMatchObject({
    quantity: '20',
    price: '320',
    value: 640000,
  });
  // Month ends before and after the split agree.
  expect(
    store
      .performance(W, 2, '', '2026-02-28')
      .points.map((p) => p.currencies[0]?.value)
  ).toEqual([640000, 640000]);
  // A newer price is used as it is.
  store.setPrice(W, { symbol: '2330', price: '330', date: '2026-02-20' });
  expect(store.investments(W, broker.id).holdings[0]).toMatchObject({
    price: '330',
    value: 660000,
  });
});

it('tags: usage, rename, merge and remove everywhere', async () => {
  const wallet = await newAccount('錢包', { opening: '10000' });
  spend(wallet.id, { tags: '旅行,日本', date: '2026-11-01' });
  spend(wallet.id, { tags: '旅遊', date: '2026-11-03' });
  spend(wallet.id, { tags: '旅遊,旅行', date: '2026-11-02' });
  const removed = spend(wallet.id, { tags: '旅遊' });
  store.setDeleted(W, { id: removed.id, revision: 1, deleted: true });
  store.createSchedule(W, {
    id: randomUUID(),
    kind: 'expense',
    payee: '機票',
    category: '交通',
    tags: '旅遊,日本',
    accountId: wallet.id,
    amount: '10',
    frequency: 'year',
    interval: 1,
    startDate: '2027-01-01',
  });
  expect(store.tags(W)).toEqual([
    { tag: '旅行', uses: 2, last: '2026-11-02' },
    { tag: '旅遊', uses: 2, last: '2026-11-03' },
    { tag: '日本', uses: 1, last: '2026-11-01' },
  ]);
  // Merging: the one with both keeps a single tag.
  expect(store.renameTag(W, { from: '旅遊', to: '旅行' })).toEqual({
    updated: 3,
    schedules: 1,
    merged: true,
  });
  expect(store.tags(W).map((t) => [t.tag, t.uses])).toEqual([
    ['旅行', 3],
    ['日本', 1],
  ]);
  expect(store.schedules(W)[0].tags).toBe('旅行,日本');
  expect((await source()).transactions.map((t: any) => t.tags).sort()).toEqual([
    '旅行',
    '旅行',
    '旅行',
    '旅行,日本',
  ]);
  // Removing a tag.
  expect(store.renameTag(W, { from: '日本', to: '' })).toMatchObject({
    updated: 1,
    merged: false,
  });
  expect(store.tags(W).map((t) => t.tag)).toEqual(['旅行']);
  expect(store.schedules(W)[0].tags).toBe('旅行');
  expect(() => store.renameTag(W, { from: '日本', to: 'x' })).toThrow(
    '找不到這個標籤'
  );
  expect(() => store.renameTag(W, { from: '旅行', to: 'a,b' })).toThrow(
    '標籤不能包含逗號'
  );
  expect(() => store.renameTag(W, { from: '旅行', to: '旅行' })).toThrow(
    '新名稱與原本相同'
  );
});

it('investments: months of past closes still to fetch', async () => {
  const broker = await newAccount('券商歷史', {
    type: 'investment',
    opening: '100000',
  });
  store.createTrade(W, {
    id: randomUUID(),
    accountId: broker.id,
    symbol: '2454',
    name: '聯發科',
    kind: 'buy',
    date: '2026-10-15',
    quantity: '1',
    price: '1000',
    fee: '0',
  });
  // A daily-sync or hand-entered close does not count as fetched history.
  store.setPrice(W, { symbol: '2454', price: '1100', date: '2026-11-03' });
  const need = () =>
    store.historyNeeds(W, '2026-12-23').find((row) => row.symbol === '2454');
  expect(need()).toEqual({
    symbol: '2454',
    currency: 'TWD',
    months: ['2026-10', '2026-11', '2026-12'],
  });
  expect(
    store.savePrices(W, [
      {
        symbol: '2454',
        date: '2026-11-03',
        price: '999',
        source: 'TWSE歷史',
        open: '990.00',
        high: '1001.00',
        low: '985.00',
        volume: '1200000',
      },
      { symbol: '2454', date: '2026-11-04', price: '1110', source: 'TWSE歷史' },
    ])
  ).toBe(1);
  // The existing close is kept but gains the day's bar; November now
  // counts as fetched.
  expect(store.priceHistory(W, '2454', 5)['2454']).toEqual([
    {
      date: '2026-11-03',
      price: '1100',
      open: '990.00',
      high: '1001.00',
      low: '985.00',
      volume: '1200000',
    },
    {
      date: '2026-11-04',
      price: '1110',
      open: '',
      high: '',
      low: '',
      volume: '',
    },
  ]);
  expect(store.priceHistory(W, '2454', 5, '2026-11-04')['2454']).toHaveLength(
    1
  );
  expect(need()?.months).toEqual(['2026-10', '2026-12']);
  // At most five years back.
  expect(
    store.historyNeeds(W, '2032-12-23').find((row) => row.symbol === '2454')
      ?.months[0]
  ).toBe('2027-12');
});

it('review: a month against the last, and 分類健檢 for a year', async () => {
  const cash = await newAccount('錢包', { opening: '100000' });
  const spend = (
    date: string,
    category: string,
    payee: string,
    amount: string
  ) =>
    store.createTransaction(W, {
      id: randomUUID(),
      accountId: cash.id,
      kind: 'expense',
      amount,
      date,
      category,
      payee,
    });
  for (const name of ['飲食', '娛樂'])
    store.createCategory(W, { id: randomUUID(), kind: 'expense', name });
  const food = store.createCategory(W, {
    id: randomUUID(),
    kind: 'expense',
    name: '居住',
  });
  store.createCategory(W, {
    id: randomUUID(),
    kind: 'expense',
    name: '管理費',
    parentId: food.id,
  });
  spend('2026-10-03', '飲食', '全家', '1000');
  spend('2026-11-03', '飲食', '全家', '3000');
  spend('2026-11-04', '飲食', '鼎泰豐', '2000');
  spend('2026-11-05', '', '神秘商店', '1500');
  spend('2026-11-06', '娛樂/電影', '威秀', '50');
  const month = store.review(W, { period: 'month', at: '2026-11' });
  expect(month).toMatchObject({ total: 655000, previous: 100000 });
  expect(month.categories[0]).toMatchObject({
    category: '飲食',
    amount: 500000,
    share: 76.3,
    previous: 100000,
  });
  // 飲食 is 76.3% with no sub-categories; 未分類 is 22.9%.
  expect(month.checks.map((item) => `${item.kind}:${item.category}`)).toEqual([
    'unclear:未分類',
    'big:飲食',
  ]);
  expect(month.checks[1].payees.map((item) => item.payee)).toEqual([
    '全家',
    '鼎泰豐',
  ]);
  // A year also lists rarely and never used categories.
  const year = store.review(W, { period: 'year', at: '2026' });
  expect(year.checks.map((item) => `${item.kind}:${item.category}`)).toEqual(
    expect.arrayContaining(['tiny:娛樂/電影', 'unused:居住'])
  );
  expect(() => store.review(W, { period: 'week', at: '2026' })).toThrow(
    'month 或 year'
  );
});
