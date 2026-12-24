// @ts-check
import { CURRENCIES } from '../finance-currencies.mjs';
import { financeMonth, safe, today } from './values.mjs';

/** @import { FinanceDeps, FinanceRow } from '../finance-types' */

/**
 * The app's lists and totals, the monthly snapshot and the export.
 *
 * @param {Pick<FinanceDeps, 'baseOf' | 'categoryPath' | 'convert' | 'db' | 'entry' | 'holdingsAt' | 'ratesOn' | 'ruleList'>} deps
 */
export function createFinanceOverview({
  baseOf,
  categoryPath,
  convert,
  db,
  entry,
  holdingsAt,
  ratesOn,
  ruleList,
}) {
  /**
   * Accounts with balances, categories, payees and tags: the app's lists.
   *
   * @param {string} workspace
   */
  function overview(workspace) {
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance, (SELECT COUNT(*) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0 AND t.status='uncleared') AS uncleared FROM accounts a WHERE workspace=? ORDER BY archived,sort,name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    // Investment accounts: market value of what they hold, next to cash.
    /** @type {Map<string, { value: number, cost: number }>} */
    const held = new Map();
    for (const item of holdingsAt(workspace, today())) {
      const sum = held.get(item.accountId) ?? { value: 0, cost: 0 };
      held.set(item.accountId, {
        value: safe(sum.value + item.value),
        // An unpriced holding counts as 0 value; leave its cost out too.
        cost: safe(sum.cost + (item.price === null ? 0 : item.cost)),
      });
    }
    for (const row of accounts) {
      row.invested = held.get(row.id)?.value ?? 0;
      // What the holdings cost, for the gain badge on the account list.
      row.investedCost = held.get(row.id)?.cost ?? 0;
    }
    const categories = db
      .prepare(
        'SELECT * FROM categories WHERE workspace=? ORDER BY kind,sort,name'
      )
      .all(workspace)
      .map((row) => ({ ...row, path: categoryPath(row) }));
    const payees = db
      .prepare(
        `SELECT payee, COUNT(*) AS uses, MAX(date) AS last FROM transactions WHERE workspace=? AND deleted=0 AND payee!='' AND kind!='trade' GROUP BY payee ORDER BY last DESC LIMIT 500`
      )
      .all(workspace)
      .map((row) => {
        // What this payee was used with last time, for quick entry.
        // The payee was just grouped from these transactions.
        const last = /** @type {FinanceRow} */ (
          db
            .prepare(
              'SELECT id FROM transactions WHERE workspace=? AND deleted=0 AND payee=? ORDER BY date DESC,createdAt DESC LIMIT 1'
            )
            .get(workspace, row.payee)
        );
        const item = entry(workspace, last.id);
        return {
          ...row,
          kind: item.kind,
          category: item.category,
          accountId: item.accountId,
        };
      });
    const tags = [
      ...new Set(
        db
          .prepare(
            "SELECT tags FROM transactions WHERE workspace=? AND deleted=0 AND tags!=''"
          )
          .all(workspace)
          .flatMap((row) => row.tags.split(','))
      ),
    ].sort();
    const base = baseOf(workspace);
    const rates = ratesOn(workspace);
    let assets = 0;
    let liabilities = 0;
    /** @type {Set<string>} */
    const missing = new Set();
    for (const row of accounts) {
      if (row.archived) continue;
      const value = convert(
        safe(row.balance + row.invested),
        row.currency,
        base,
        rates
      );
      if (value === null) {
        missing.add(row.currency);
        continue;
      }
      if (row.type === 'credit' || row.type === 'loan')
        liabilities = safe(liabilities + value);
      else assets = safe(assets + value);
    }
    return {
      accounts,
      categories,
      payees,
      tags,
      baseCurrency: base,
      rates,
      rules: ruleList(workspace),
      total: {
        assets,
        liabilities,
        net: safe(assets + liabilities),
        missing: [...missing],
      },
    };
  }
  /**
   * One month's accounts, transactions and totals, and the watchlist.
   *
   * @param {string} workspace
   * @param {string} month YYYY-MM, checked here
   */
  function snapshot(workspace, month) {
    financeMonth(month);
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance FROM accounts a WHERE workspace=? ORDER BY name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    const rows = db
      .prepare(
        'SELECT * FROM transactions WHERE workspace=? AND date LIKE ? ORDER BY date DESC,createdAt DESC LIMIT 200'
      )
      .all(workspace, `${month}-%`);
    /** @type {FinanceRow[]} */
    const entries = rows.map((row) => ({
      ...row,
      postings: db
        .prepare(
          'SELECT p.*,a.name,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=? ORDER BY amount'
        )
        .all(row.id),
    }));
    const totals = db
      .prepare(
        `SELECT a.currency,t.kind,t.category,SUM(p.amount) AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.date LIKE ? AND t.deleted=0 AND t.kind IN ('income','expense') GROUP BY a.currency,t.kind,t.category`
      )
      .all(workspace, `${month}-%`);
    for (const row of totals) safe(row.amount);
    for (const unit of Object.keys(CURRENCIES))
      for (const kind of ['income', 'expense'])
        safe(
          totals
            .filter((row) => row.currency === unit && row.kind === kind)
            .reduce((sum, row) => sum + row.amount, 0)
        );
    return {
      month,
      accounts,
      entries,
      totals,
      watchlist: db
        .prepare(
          'SELECT * FROM watchlist WHERE workspace=? AND active=1 ORDER BY symbol'
        )
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  /**
   * Everything the workspace has in the index, for download.
   *
   * @param {string} workspace
   */
  function exportData(workspace) {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      workspace,
      accounts: db
        .prepare('SELECT * FROM accounts WHERE workspace=? ORDER BY id')
        .all(workspace),
      transactions: db
        .prepare('SELECT * FROM transactions WHERE workspace=? ORDER BY id')
        .all(workspace),
      categories: db
        .prepare('SELECT * FROM categories WHERE workspace=? ORDER BY id')
        .all(workspace),
      splits: db
        .prepare(
          'SELECT s.* FROM splits s JOIN transactions t ON t.id=s.transactionId WHERE t.workspace=? ORDER BY s.transactionId,s.line'
        )
        .all(workspace),
      postings: db
        .prepare(
          'SELECT p.* FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE t.workspace=? ORDER BY p.transactionId,p.accountId'
        )
        .all(workspace),
      watchlist: db
        .prepare('SELECT * FROM watchlist WHERE workspace=? ORDER BY symbol')
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  return { overview, snapshot, exportData };
}
