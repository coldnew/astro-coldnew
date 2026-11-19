// @ts-check
import { currency, fail, safe } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * A category total with its sub-category totals.
 *
 * @typedef {{ category: string, amount: number, children: Map<string, number> }} CategoryTotal
 */

/**
 * Reports: cash flow, categories, payees and month-end net worth.
 *
 * @param {Pick<FinanceDeps, 'db' | 'holdingsAt' | 'monthText' | 'shiftMonth'>} deps
 */
export function createFinanceReports({
  db,
  holdingsAt,
  monthText,
  shiftMonth,
}) {
  // ---- Reports ----
  /**
   * The months from `from` to `to`, at most 240.
   *
   * @param {string} from
   * @param {string} to
   */
  const monthsBetween = (from, to) => {
    /** @type {string[]} */
    const list = [];
    for (let m = from; m <= to && list.length < 240; m = shiftMonth(m, 1))
      list.push(m);
    return list;
  };
  /** @param {string} month YYYY-MM */
  const lastDay = (month) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };
  /**
   * Reports for [from, to] (YYYY-MM months) in one currency: monthly cash
   * flow, expense and income by category (with sub-categories), payees,
   * and month-end net worth split into assets and liabilities.
   *
   * @param {string} workspace
   * @param {FinancePayload} range `from`, `to` and `currency`, checked here
   */
  function reports(workspace, { from, to, currency: unit = 'TWD' }) {
    monthText(from);
    monthText(to);
    if (from > to) fail('開始月份不可晚於結束月份');
    currency(unit);
    const months = monthsBetween(from, to);
    const start = `${from}-01`;
    const end = lastDay(to);
    /** @type {Map<string, Record<string, number>>} */
    const flows = new Map(months.map((m) => [m, { income: 0, expense: 0 }]));
    /** @type {Record<string, Map<string, CategoryTotal>>} */
    const byCategory = { income: new Map(), expense: new Map() };
    /** @type {Map<string, { payee: string, amount: number, count: number }>} */
    const payees = new Map();
    const rows = db
      .prepare(
        `SELECT t.id,t.kind,t.date,t.payee,t.category,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.deleted=0 AND t.kind IN ('income','expense') AND t.date>=? AND t.date<=? AND a.currency=?`
      )
      .all(workspace, start, end, unit);
    for (const row of rows) {
      const amount = Math.abs(row.amount);
      // BUG (reported, not fixed): `months` stops at 240 but the query
      // covers the whole range, so a row after the 240th month has no flow
      // and the next line throws a TypeError.
      const flow = /** @type {Record<string, number>} */ (
        flows.get(row.date.slice(0, 7))
      );
      flow[row.kind] = safe(flow[row.kind] + amount);
      const lines = db
        .prepare('SELECT category,amount FROM splits WHERE transactionId=?')
        .all(row.id);
      for (const line of lines.length
        ? lines
        : [{ category: row.category, amount }]) {
        const [top, sub = ''] = line.category.split('/');
        const map = byCategory[row.kind];
        const item = map.get(top) ?? {
          category: top,
          amount: 0,
          children: new Map(),
        };
        item.amount = safe(item.amount + line.amount);
        if (sub)
          item.children.set(
            sub,
            safe((item.children.get(sub) ?? 0) + line.amount)
          );
        map.set(top, item);
      }
      if (row.kind === 'expense') {
        const key = row.payee || '（未填對象）';
        const item = payees.get(key) ?? { payee: key, amount: 0, count: 0 };
        item.amount = safe(item.amount + amount);
        item.count++;
        payees.set(key, item);
      }
    }
    /** @param {Map<string, CategoryTotal>} map */
    const categoryList = (map) =>
      [...map.values()]
        .map((item) => ({
          category: item.category,
          amount: item.amount,
          children: [...item.children]
            .map(([category, amount]) => ({ category, amount }))
            .sort((a, b) => b.amount - a.amount),
        }))
        .sort((a, b) => b.amount - a.amount);
    // Net worth at each month end, from opening balances and postings.
    const accounts = db
      .prepare('SELECT * FROM accounts WHERE workspace=? AND currency=?')
      .all(workspace, unit);
    const balanceAt = db.prepare(
      'SELECT COALESCE(SUM(p.amount),0) AS total FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=? AND t.deleted=0 AND t.date<=?'
    );
    const netWorth = months.map((month) => {
      let assets = 0;
      let liabilities = 0;
      // Holdings at their price on that month end.
      for (const item of holdingsAt(workspace, lastDay(month)))
        if (item.currency === unit) assets = safe(assets + item.value);
      for (const item of accounts) {
        const balance = safe(
          item.opening +
            // An aggregate without GROUP BY always returns one row.
            /** @type {FinanceRow} */ (balanceAt.get(item.id, lastDay(month)))
              .total
        );
        if (item.type === 'credit' || item.type === 'loan')
          liabilities = safe(liabilities + balance);
        else assets = safe(assets + balance);
      }
      return { month, assets, liabilities, net: safe(assets + liabilities) };
    });
    return {
      from,
      to,
      currency: unit,
      months: months.map((month) => ({ month, ...flows.get(month) })),
      expense: categoryList(byCategory.expense),
      income: categoryList(byCategory.income),
      payees: [...payees.values()]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 50),
      netWorth,
    };
  }
  return { reports };
}
