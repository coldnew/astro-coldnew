/**
 * Shapes shared by the finance modules (`finance-*.mjs` and
 * `finance-store/*.mjs`): the SQLite index, the transaction runner and the
 * functions one store module hands to another.
 */
import type { SQLInputValue, StatementResultingChanges } from 'node:sqlite';
import type { createFinanceAccounts } from './finance-store/accounts.mjs';
import type { createFinanceInvestments } from './finance-store/investments.mjs';
import type { createFinanceRates } from './finance-store/rates.mjs';
import type { createFinanceRules } from './finance-store/rules.mjs';
import type { createFinanceTransactions } from './finance-store/transactions.mjs';
import type { createFinanceBudgets } from './finance-store/budgets.mjs';
import type { createFinanceCategories } from './finance-store/categories.mjs';

/**
 * A row read from the finance index. Its columns follow the tables created
 * in `finance-store/schema.mjs`; the modules read them by name and trust
 * that schema, so the values stay loose.
 */
export type FinanceRow = Record<string, any>;

/**
 * A request body (parsed JSON) handed to a store method. Each method checks
 * the fields it reads (`text`, `uuid`, `moneyMinor`… in `values.mjs`).
 */
export type FinancePayload = Record<string, any>;

type Named = Record<string, SQLInputValue>;

/** A prepared statement of the finance index (`node:sqlite`). */
export type FinanceStatement = {
  get(...anonymous: SQLInputValue[]): FinanceRow | undefined;
  get(named: Named, ...anonymous: SQLInputValue[]): FinanceRow | undefined;
  all(...anonymous: SQLInputValue[]): FinanceRow[];
  all(named: Named, ...anonymous: SQLInputValue[]): FinanceRow[];
  run(...anonymous: SQLInputValue[]): StatementResultingChanges;
  run(named: Named, ...anonymous: SQLInputValue[]): StatementResultingChanges;
};

/** The finance index database (a `DatabaseSync` with loose rows). */
export type FinanceDb = {
  prepare(sql: string): FinanceStatement;
  exec(sql: string): void;
  close(): void;
};

/**
 * Runs `operation` in one `BEGIN IMMEDIATE` transaction; with `write`
 * (the default) the ledger source file is written before the commit.
 */
export type FinanceAtomic = <T>(operation: () => T, write?: boolean) => T;

type Accounts = ReturnType<typeof createFinanceAccounts>;
type Transactions = ReturnType<typeof createFinanceTransactions>;
type Investments = ReturnType<typeof createFinanceInvestments>;
type Rates = ReturnType<typeof createFinanceRates>;
type Rules = ReturnType<typeof createFinanceRules>;
type Budgets = ReturnType<typeof createFinanceBudgets>;
type Categories = ReturnType<typeof createFinanceCategories>;

/**
 * Everything `finance-store.mjs` can hand to a store module; each
 * `createFinanceX` takes the `Pick` it needs.
 */
export type FinanceDeps = {
  db: FinanceDb;
  atomic: FinanceAtomic;
  account: Accounts['account'];
  transaction: Accounts['transaction'];
  flag: Accounts['flag'];
  order: Accounts['order'];
  tagList: Transactions['tagList'];
  ensureCategories: Transactions['ensureCategories'];
  rehash: Transactions['rehash'];
  insertTransaction: Transactions['insertTransaction'];
  entry: Transactions['entry'];
  tradeOf: Investments['tradeOf'];
  fixedText: Investments['fixedText'];
  holdingsAt: Investments['holdingsAt'];
  baseOf: Rates['baseOf'];
  ratesOn: Rates['ratesOn'];
  convert: Rates['convert'];
  ruleFor: Rules['ruleFor'];
  ruleList: Rules['ruleList'];
  monthText: Budgets['monthText'];
  shiftMonth: Budgets['shiftMonth'];
  categoryPath: Categories['categoryPath'];
};
