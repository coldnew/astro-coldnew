import { describe, expect, it } from 'vitest';
import type { Entry } from '../finance-app-model';
import { type LedgerQuery, queryParams, summarize } from './ledger-question';

const entry = (fields: Partial<Entry>) =>
  ({
    id: Math.random().toString(36),
    kind: 'expense',
    date: '2026-12-10',
    payee: '',
    category: '',
    memo: '',
    tags: '',
    status: '',
    revision: 1,
    deleted: 0,
    accountId: 'cash',
    toAccountId: null,
    currency: 'TWD',
    amount: 0,
    splits: [],
    pageId: '',
    ...fields,
  }) as Entry;
const query: LedgerQuery = {
  kind: 'expense',
  from: '2026-12-01',
  to: '2026-12-23',
  label: '本月',
  previous: null,
  category: '飲食',
  accountId: '',
  payee: '',
  uncertain: [],
};

describe('summarize', () => {
  const entries = [
    entry({ payee: '全家', category: '飲食/午餐', amount: 18000 }),
    entry({
      payee: '星巴克',
      category: '飲食/咖啡',
      amount: 13500,
      accountId: 'cathay',
    }),
    entry({ payee: '台鐵', category: '交通', amount: 50000 }),
    entry({ kind: 'income', category: '飲食', amount: 99900 }),
    entry({ category: '飲食/午餐', amount: 99900, deleted: 1 }),
    // A split: only its 飲食 line counts.
    entry({
      payee: '家樂福',
      amount: 50000,
      splits: [
        { line: 1, category: '飲食/日用品', amount: 20000, memo: '' },
        { line: 2, category: '居家', amount: 30000, memo: '' },
      ],
    }),
  ];

  it('totals the asked category, splits by their matching lines', () => {
    const summary = summarize(entries, query);
    expect(summary.totals).toEqual({ TWD: 51500 });
    expect(summary.count).toBe(3);
    expect(summary.parts.map((part) => [part.label, part.amount])).toEqual([
      ['飲食/日用品', 20000],
      ['飲食/午餐', 18000],
      ['飲食/咖啡', 13500],
    ]);
    expect(summary.largest.map((item) => item.payee)).toEqual([
      '家樂福',
      '全家',
      '星巴克',
    ]);
  });

  it('groups by top-level category without one, and narrows by payee', () => {
    const all = summarize(entries, { ...query, category: '' });
    expect(all.totals).toEqual({ TWD: 131500 });
    expect(all.parts.map((part) => part.label)).toEqual([
      '飲食',
      '交通',
      '居家',
    ]);
    expect(all.accounts).toEqual([
      { accountId: 'cash', currency: 'TWD', amount: 118000 },
      { accountId: 'cathay', currency: 'TWD', amount: 13500 },
    ]);
    expect(
      summarize(entries, { ...query, category: '', payee: '星巴克' }).totals
    ).toEqual({ TWD: 13500 });
  });

  it('asks the API for the period, kind and filters', () => {
    expect(
      queryParams(
        { ...query, accountId: 'cathay', payee: '星巴克' },
        {
          from: '2026-11-01',
          to: '2026-11-30',
        }
      )
    ).toEqual({
      limit: '2000',
      from: '2026-11-01',
      to: '2026-11-30',
      kind: 'expense',
      category: '飲食',
      accountId: 'cathay',
      text: '星巴克',
    });
  });
});
