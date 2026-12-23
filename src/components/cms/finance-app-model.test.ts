import { expect, test } from 'vitest';
import {
  amountText,
  categoryTree,
  cleanAmount,
  type Entry,
  groupEntries,
  keypadPress,
  money,
  periodRange,
  recentCategories,
  rowMoney,
  signedAmount,
  totals,
} from './finance-app-model';

const entry = (extra: Partial<Entry>): Entry => ({
  id: 'x',
  kind: 'expense',
  date: '2026-11-06',
  payee: '',
  category: '飲食',
  memo: '',
  tags: '',
  status: 'uncleared',
  revision: 1,
  deleted: 0,
  accountId: 'a',
  toAccountId: null,
  currency: 'TWD',
  amount: 10000,
  splits: [],
  pageId: '',
  ...extra,
});

test('amounts: minor units, typed input and display', () => {
  expect(amountText(123450, 'TWD')).toBe('1234.50');
  expect(amountText(-5, 'TWD')).toBe('-0.05');
  expect(amountText(900, 'JPY')).toBe('900');
  expect(cleanAmount('1,200', 'TWD')).toBe('1200');
  expect(cleanAmount('NT$ 80.5', 'TWD')).toBe('80.5');
  expect(cleanAmount('12.345', 'TWD')).toBe('');
  expect(cleanAmount('12.5', 'JPY')).toBe('');
  expect(cleanAmount('abc', 'TWD')).toBe('');
  expect(money(123450, 'TWD')).toMatch(/TWD\s?1,234\.50/);
});

test('periods relative to a day', () => {
  const day = new Date(2026, 0, 15);
  expect(periodRange('month', day)).toEqual({
    from: '2026-01-01',
    to: '2026-01-31',
  });
  expect(periodRange('last-month', day)).toEqual({
    from: '2025-12-01',
    to: '2025-12-31',
  });
  expect(periodRange('year', day)).toEqual({
    from: '2026-01-01',
    to: '2026-12-31',
  });
  expect(periodRange('all', day)).toEqual({ from: '', to: '' });
});

test('category tree, signed amounts, groups and totals', () => {
  const tree = categoryTree(
    [
      {
        id: 'f',
        kind: 'expense',
        name: '飲食',
        parentId: null,
        icon: '',
        sort: 1,
        archived: 0,
        path: '飲食',
      },
      {
        id: 'l',
        kind: 'expense',
        name: '午餐',
        parentId: 'f',
        icon: '',
        sort: 2,
        archived: 0,
        path: '飲食/午餐',
      },
      {
        id: 's',
        kind: 'income',
        name: '薪資',
        parentId: null,
        icon: '',
        sort: 1,
        archived: 0,
        path: '薪資',
      },
    ],
    'expense'
  );
  expect(tree.map((t) => [t.name, t.children.map((c) => c.name)])).toEqual([
    ['飲食', ['午餐']],
  ]);
  const move = entry({
    kind: 'transfer',
    category: '',
    accountId: 'a',
    toAccountId: 'b',
  });
  expect(signedAmount(move, 'a')).toBe(-10000);
  expect(signedAmount(move, 'b')).toBe(10000);
  expect(signedAmount(entry({ kind: 'income' }))).toBe(10000);
  const rows = [
    entry({ id: '1', category: '飲食/午餐' }),
    entry({ id: '2', date: '2026-10-01', category: '交通' }),
    entry({ id: '3', category: '飲食', kind: 'income', amount: 500 }),
    move,
  ];
  expect(
    groupEntries(rows, 'category', String).map((g) => [g.key, g.entries.length])
  ).toEqual([
    ['飲食', 2],
    ['交通', 1],
    ['轉帳', 1],
  ]);
  expect(groupEntries(rows, 'month', String).map((g) => g.key)).toEqual([
    '2026-11',
    '2026-10',
  ]);
  expect(totals(rows)).toEqual({ TWD: { income: 500, expense: 20000 } });
});

test('keypad builds a valid amount for the currency', () => {
  const type = (keys: string, currency = 'TWD') =>
    [...keys].reduce((value, key) => keypadPress(value, key, currency), '');
  expect(type('180')).toBe('180');
  expect(type('0.5')).toBe('0.5');
  expect(type('.5')).toBe('0.5');
  expect(type('05')).toBe('5');
  expect(type('12.345')).toBe('12.34'); // two decimals for TWD
  expect(type('1..2')).toBe('1.2');
  expect(type('12.', 'JPY')).toBe('12'); // no decimals for JPY
  expect(type('1234567890123')).toBe('123456789012'); // 12 digits max
  expect(keypadPress('12', '⌫', 'TWD')).toBe('1');
  expect(cleanAmount(type('99.9'), 'TWD')).toBe('99.9');
});

test('quick categories put the recently used ones first', () => {
  const categories = [
    { kind: 'expense', path: '交通' },
    { kind: 'expense', path: '飲食' },
    { kind: 'expense', path: '舊分類', archived: 1 },
    { kind: 'income', path: '薪資' },
  ];
  const payees = [
    { kind: 'expense', category: '飲食' },
    { kind: 'expense', category: '飲食' },
    { kind: 'expense', category: '舊分類' },
    { kind: 'income', category: '薪資' },
  ];
  expect(recentCategories(payees, categories, 'expense')).toEqual([
    '飲食',
    '交通',
  ]);
  expect(recentCategories(payees, categories, 'income')).toEqual(['薪資']);
});

test('rowMoney drops the base currency code and zero decimals', () => {
  expect(rowMoney(-56200, 'TWD', 'TWD')).toBe('-562');
  expect(rowMoney(10250, 'TWD', 'TWD')).toBe('102.50');
  expect(rowMoney(-123400000, 'TWD', 'TWD')).toBe('-1,234,000');
  expect(rowMoney(-1230, 'USD', 'TWD')).toBe('-USD 12.30');
  expect(rowMoney(1500, 'JPY', 'TWD')).toBe('JPY 1,500');
  expect(rowMoney(0, 'TWD', 'TWD')).toBe('0');
});
