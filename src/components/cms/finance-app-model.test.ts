import { expect, test } from 'vitest';
import {
  amountText,
  categoryTree,
  cleanAmount,
  type Entry,
  groupEntries,
  money,
  periodRange,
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
