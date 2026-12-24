import { CURRENCIES } from '../../scripts/finance/finance-currencies.mjs';

export type FinanceAccount = {
  id: string;
  name: string;
  currency: string;
  opening: number;
  balance: number;
};
export type FinanceEntry = {
  id: string;
  kind: 'income' | 'expense' | 'transfer';
  date: string;
  payee: string;
  category: string;
  memo: string;
  pageId: string;
  pagePath?: string | null;
  pageTitle?: string | null;
  revision: number;
  deleted: number;
  postings: {
    accountId: string;
    amount: number;
    name: string;
    currency: string;
  }[];
};
export type FinanceData = {
  month: string;
  accounts: FinanceAccount[];
  entries: FinanceEntry[];
  totals: {
    currency: string;
    kind: string;
    category: string;
    amount: number;
  }[];
  watchlist: {
    symbol: string;
    name: string;
    priceMinor: number | null;
    tradeDate: string | null;
    fetchedAt: string | null;
  }[];
  sync: {
    attemptedAt: string;
    error: string | null;
    succeededAt: string | null;
  } | null;
};
export const localFinanceMonth = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
};
export const financeAmount = (minor: number, currency: string) =>
  new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currencyDisplay: 'code',
    currency,
  }).format(minor / 10 ** (CURRENCIES[currency] ?? 2));
