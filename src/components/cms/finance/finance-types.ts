import type { Category, Entry } from '../finance-app-model';
import type { useFinance } from './use-finance';

export type Account = {
  id: string;
  name: string;
  currency: string;
  opening: number;
  type: string;
  archived: number;
  sort: number;
  /** Credit card limit in minor units; 0 when none is set. */
  creditLimit?: number;
  /** A named group such as 「美股帳戶」; '' is 未分組. */
  groupName?: string;
  /** Logo source: a site such as esunbank.com or an image address; '' guesses from the name. */
  logo?: string;
  balance: number;
  /** Market value of an investment account's holdings. */
  invested?: number;
  /** What those holdings cost (average cost), for the gain badge. */
  investedCost?: number;
  uncleared: number;
};
type Payee = {
  payee: string;
  kind: Entry['kind'];
  category: string;
  accountId: string;
};
export type Overview = {
  accounts: Account[];
  categories: Category[];
  payees: Payee[];
  tags: string[];
  baseCurrency: string;
  rates: Record<string, { rate: string; date: string; source: string }>;
  total: {
    assets: number;
    liabilities: number;
    net: number;
    missing: string[];
  };
  rules: { id: string; keyword: string; kind: string; category: string }[];
};

export type Shared = {
  workspace: string;
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onSaved: (status: string) => void;
  onError: (error: string) => void;
  onShowAccounts: () => void;
  /** Opens 交易 with these filters (e.g. from a 問帳本 answer). */
  onShowTransactions?: (filter: TransactionFilter) => void;
  version: number;
};
/** Filters 交易 can open with. */
export type TransactionFilter = {
  from: string;
  to: string;
  kind?: string;
  category?: string;
  accountId?: string;
  text?: string;
};
