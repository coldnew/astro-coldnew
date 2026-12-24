/** Pure helpers for the finance app (no React, no network). */

import { CURRENCIES } from '../../../scripts/finance/finance-currencies.mjs';
import { monthEnd, shiftMonth } from '../../lib/calendar-dates.mjs';

export const DECIMALS: Record<string, number> = CURRENCIES;

export const ACCOUNT_TYPES = [
  ['cash', '現金'],
  ['bank', '銀行'],
  ['credit', '信用卡'],
  ['savings', '儲蓄'],
  ['investment', '投資'],
  ['loan', '貸款'],
  ['asset', '資產'],
] as const;
export type AccountType = (typeof ACCOUNT_TYPES)[number][0];
export const accountTypeLabel = (type: string) =>
  ACCOUNT_TYPES.find(([key]) => key === type)?.[1] ?? type;
/** Credit cards and loans are what you owe. */
export const isLiability = (type: string) =>
  type === 'credit' || type === 'loan';

export const STATUS_LABELS: Record<string, string> = {
  uncleared: '未結清',
  cleared: '已結清',
  reconciled: '已核對',
};
export const nextStatus = (status: string) =>
  status === 'uncleared' ? 'cleared' : 'uncleared';

/** Minor units → the decimal string the API takes ("1234.50"). */
export function amountText(minor: number, currency: string) {
  const scale = DECIMALS[currency] ?? 2;
  const sign = minor < 0 ? '-' : '';
  const value = Math.abs(minor);
  if (!scale) return `${sign}${value}`;
  const whole = Math.floor(value / 10 ** scale);
  const part = String(value % 10 ** scale).padStart(scale, '0');
  return `${sign}${whole}.${part}`;
}

/** What people type ("1,200", "NT$ 80", "12.5") → API decimal string, or ''. */
export function cleanAmount(value: string, currency: string) {
  const text = value.replace(/[,\s]/g, '').replace(/^(NT\$|\$|¥|￥)/i, '');
  const scale = DECIMALS[currency] ?? 2;
  const pattern = scale
    ? new RegExp(`^\\d{1,12}(\\.\\d{1,${scale}})?$`)
    : /^\d{1,12}$/;
  return pattern.test(text) ? text : '';
}

/** One keypad press on the amount being typed; keeps it a valid {@link cleanAmount} draft. */
export function keypadPress(value: string, key: string, currency: string) {
  const scale = DECIMALS[currency] ?? 2;
  if (key === '⌫') return value.slice(0, -1);
  if (key === '.')
    return !scale || value.includes('.') ? value : `${value || '0'}.`;
  if (!/^\d$/.test(key)) return value;
  const [whole, part] = value.split('.');
  if (part !== undefined) return part.length < scale ? value + key : value;
  if (whole === '0') return key;
  return whole.length < 12 ? value + key : value;
}

/** Category paths for quick picks: most recently used (via payees) first, then the rest. */
export function recentCategories(
  payees: { kind: string; category: string }[],
  categories: { kind: string; path: string; archived?: number | boolean }[],
  kind: string
) {
  const open = categories
    .filter((item) => item.kind === kind && !item.archived)
    .map((item) => item.path);
  const used = payees
    .filter((item) => item.kind === kind && open.includes(item.category))
    .map((item) => item.category);
  return [...new Set([...used, ...open])];
}

export const money = (minor: number, currency: string) =>
  new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currencyDisplay: 'code',
    currency,
    minimumFractionDigits: DECIMALS[currency] ?? 2,
    maximumFractionDigits: DECIMALS[currency] ?? 2,
  }).format(minor / 10 ** (DECIMALS[currency] ?? 2));

/**
 * Short form for list rows: the base currency needs no code, and a whole
 * amount no zero decimals (-TWD 562.00 → -562; USD 12.30 stays coded).
 */
export const rowMoney = (minor: number, currency: string, base: string) => {
  const scale = DECIMALS[currency] ?? 2;
  const whole = minor % 10 ** scale === 0;
  const text = new Intl.NumberFormat('zh-TW', {
    minimumFractionDigits: whole ? 0 : scale,
    maximumFractionDigits: scale,
  }).format(Math.abs(minor) / 10 ** scale);
  return `${minor < 0 ? '-' : ''}${currency === base ? '' : `${currency} `}${text}`;
};

const pad = (n: number) => String(n).padStart(2, '0');
export const dayText = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export type Period = 'month' | 'last-month' | 'year' | 'all' | 'custom';
export const PERIODS: [Period, string][] = [
  ['month', '本月'],
  ['last-month', '上月'],
  ['year', '今年'],
  ['all', '全部'],
  ['custom', '自訂'],
];
/** The date range of a period preset, relative to `today`. */
export function periodRange(period: Period, today = new Date()) {
  // Today's local calendar date, then calendar arithmetic on the strings.
  const month = dayText(today).slice(0, 7);
  const y = month.slice(0, 4);
  if (period === 'month') return { from: `${month}-01`, to: monthEnd(month) };
  if (period === 'last-month') {
    const last = shiftMonth(month, -1);
    return { from: `${last}-01`, to: monthEnd(last) };
  }
  if (period === 'year') return { from: `${y}-01-01`, to: `${y}-12-31` };
  return { from: '', to: '' };
}

export type Category = {
  id: string;
  kind: 'income' | 'expense';
  name: string;
  parentId: string | null;
  icon: string;
  sort: number;
  archived: number;
  path: string;
};
/** Top-level categories of a kind, each with its sub-categories. */
export function categoryTree(categories: Category[], kind: string) {
  const own = categories.filter((item) => item.kind === kind);
  return own
    .filter((item) => !item.parentId)
    .map((parent) => ({
      ...parent,
      children: own.filter((item) => item.parentId === parent.id),
    }));
}

export type Entry = {
  id: string;
  /** `trade`: the cash side of an investment buy or sell. */
  kind: 'income' | 'expense' | 'transfer' | 'trade';
  date: string;
  payee: string;
  category: string;
  memo: string;
  tags: string;
  status: string;
  revision: number;
  deleted: number;
  accountId: string;
  toAccountId: string | null;
  currency: string;
  amount: number;
  /** Cross-currency transfers: what arrived, in the other account's currency. */
  toCurrency?: string | null;
  toAmount?: number | null;
  balance?: number | null;
  splits: { line: number; category: string; amount: number; memo: string }[];
  postings?: { accountId: string; amount: number }[];
  /** Owned by an investment record (buy/sell cash or a dividend). */
  tradeId?: string | null;
  receipts?: { file: string; name: string; size: number; createdAt: string }[];
  pageId: string;
  pagePath?: string | null;
  pageTitle?: string | null;
};
/** Signed amount from an account's point of view (or the transaction's). */
export function signedAmount(entry: Entry, accountId?: string) {
  if (entry.kind === 'trade') return entry.postings?.[0]?.amount ?? 0;
  if (entry.kind === 'income') return entry.amount;
  if (entry.kind === 'expense') return -entry.amount;
  if (accountId)
    return entry.toAccountId === accountId
      ? (entry.toAmount ?? entry.amount)
      : -entry.amount;
  return 0;
}
export const entryCategory = (entry: Entry) =>
  entry.kind === 'trade'
    ? '投資'
    : entry.kind === 'transfer'
      ? '轉帳'
      : entry.splits.length
        ? `分割（${entry.splits.length}）`
        : entry.category;

export type GroupBy = 'none' | 'date' | 'month' | 'category' | 'account';
/** Rows grouped for the table, keeping their order; each group has totals. */
export function groupEntries(
  entries: Entry[],
  by: GroupBy,
  accountName: (id: string) => string
) {
  if (by === 'none') return [{ key: '', label: '', entries }];
  const groups = new Map<
    string,
    { key: string; label: string; entries: Entry[] }
  >();
  for (const entry of entries) {
    const key =
      by === 'date'
        ? entry.date
        : by === 'month'
          ? entry.date.slice(0, 7)
          : by === 'category'
            ? entryCategory(entry).split('/')[0]
            : entry.accountId;
    const label = by === 'account' ? accountName(key) : key;
    if (!groups.has(key)) groups.set(key, { key, label, entries: [] });
    groups.get(key)?.entries.push(entry);
  }
  return [...groups.values()];
}
/** Income and expense per currency (transfers excluded). */
export function totals(entries: Entry[]) {
  const result: Record<string, { income: number; expense: number }> = {};
  for (const entry of entries) {
    if ((entry.kind !== 'income' && entry.kind !== 'expense') || entry.deleted)
      continue;
    result[entry.currency] ??= { income: 0, expense: 0 };
    result[entry.currency][entry.kind] += entry.amount;
  }
  return result;
}
