// Kept apart from FinanceApp so the app shell can read tab names without loading the finance UI.
export type FinanceTab =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'goals'
  | 'bills'
  | 'investments'
  | 'reports'
  | 'accounts'
  | 'categories';
export const FINANCE_TAB_LABELS: [FinanceTab, string][] = [
  ['overview', '總覽'],
  ['transactions', '交易'],
  ['budgets', '預算'],
  ['goals', '目標'],
  ['bills', '帳單'],
  ['investments', '投資'],
  ['reports', '報表'],
  ['accounts', '帳戶'],
  ['categories', '分類'],
];
export const FINANCE_TABS: FinanceTab[] = FINANCE_TAB_LABELS.map(
  ([key]) => key
);
