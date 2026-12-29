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
    for (let m = from; m <= to; m = shiftMonth(m, 1)) {
      if (list.length === 240) fail('報表範圍最多 240 個月（20 年）');
      list.push(m);
    }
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
    /** Spending by the account that paid (payment method). @type {Map<string, { accountId: string, amount: number, count: number }>} */
    const paidFrom = new Map();
    const rows = db
      .prepare(
        `SELECT t.id,t.kind,t.date,t.payee,t.category,p.amount,p.accountId FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.deleted=0 AND t.kind IN ('income','expense') AND t.date>=? AND t.date<=? AND a.currency=?`
      )
      .all(workspace, start, end, unit);
    for (const row of rows) {
      const amount = Math.abs(row.amount);
      // `months` covers the whole queried range (longer ones are refused).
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
        const paid = paidFrom.get(row.accountId) ?? {
          accountId: row.accountId,
          amount: 0,
          count: 0,
        };
        paid.amount = safe(paid.amount + amount);
        paid.count++;
        paidFrom.set(row.accountId, paid);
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
      accounts: [...paidFrom.values()].sort((a, b) => b.amount - a.amount),
      netWorth,
    };
  }
  /** Category names that say nothing about where the money went. */
  const UNCLEAR = /^(|未分類|其他支出)$|^其他/;
  /**
   * 回顧 (FIN-REV01): one month or one year of spending against the period
   * before, and 分類健檢: what the categories say about it. Numbers only;
   * no model is involved.
   *
   * @param {string} workspace
   * @param {FinancePayload} options `period` ('month' | 'year'), `at`
   *   (YYYY-MM or YYYY) and `currency`
   */
  function review(workspace, { period, at, currency: unit = 'TWD' }) {
    const year = period === 'year';
    if (!year && period !== 'month') fail('回顧期間只能是 month 或 year');
    const text = String(at ?? '');
    if (!year) monthText(text);
    else if (!/^\d{4}$/.test(text)) fail('回顧年份無效');
    const from = year ? `${text}-01` : text;
    const to = year ? `${text}-12` : text;
    const before = year
      ? { from: `${Number(text) - 1}-01`, to: `${Number(text) - 1}-12` }
      : { from: shiftMonth(text, -1), to: shiftMonth(text, -1) };
    const now = reports(workspace, { from, to, currency: unit });
    const then = reports(workspace, { ...before, currency: unit });
    /** @param {{ amount: number }[]} list */
    const sum = (list) =>
      list.reduce((total, item) => safe(total + item.amount), 0);
    const total = sum(now.expense);
    const previous = sum(then.expense);
    const share = (/** @type {number} */ amount) =>
      total ? Math.round((amount / total) * 1000) / 10 : 0;
    // Who is behind each category: its top payees.
    const rows = db
      .prepare(
        `SELECT t.category, t.payee, ABS(p.amount) AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.deleted=0 AND t.kind='expense' AND t.date>=? AND t.date<=? AND a.currency=?`
      )
      .all(workspace, `${from}-01`, lastDay(to), unit);
    /** @type {Map<string, Map<string, { payee: string, amount: number, count: number }>>} */
    const behind = new Map();
    /** @type {Map<string, number>} */
    const used = new Map();
    for (const row of rows) {
      const path = String(row.category || '未分類');
      used.set(path, (used.get(path) ?? 0) + 1);
      for (const key of new Set([path, path.split('/')[0]])) {
        const payees = behind.get(key) ?? new Map();
        const payee = String(row.payee || '（未填對象）');
        const item = payees.get(payee) ?? { payee, amount: 0, count: 0 };
        item.amount = safe(item.amount + Number(row.amount));
        item.count++;
        behind.set(key, payees.set(payee, item));
      }
    }
    const top = (/** @type {string} */ key) =>
      [...(behind.get(key)?.values() ?? [])]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5);
    const lastTime = new Map(
      then.expense.map((item) => [item.category, item.amount])
    );
    const categories = now.expense.map((item) => ({
      category: item.category,
      amount: item.amount,
      share: share(item.amount),
      previous: lastTime.get(item.category) ?? 0,
      children: item.children,
    }));
    /** @type {{ kind: 'unclear' | 'big' | 'tiny' | 'unused', category: string, share: number, payees: ReturnType<typeof top>, message: string }[]} */
    const checks = [];
    const unclear = categories.filter((item) => UNCLEAR.test(item.category));
    const unclearShare = share(sum(unclear));
    if (unclearShare >= 10)
      for (const item of unclear)
        checks.push({
          kind: 'unclear',
          category: item.category,
          share: item.share,
          payees: top(item.category),
          message: `${item.share}% 的支出在「${item.category}」，看不出花在哪裡；可用「AI 建議分類」整理，或替常出現的對象建立分類。`,
        });
    for (const item of categories)
      if (
        !UNCLEAR.test(item.category) &&
        item.share >= 35 &&
        item.children.length <= 1
      )
        checks.push({
          kind: 'big',
          category: item.category,
          share: item.share,
          payees: top(item.category),
          message: `「${item.category}」占 ${item.share}%，但${item.children.length ? '只有 1 個子分類' : '沒有子分類'}，看不出錢花在哪裡；可依下面的對象拆成幾個子分類（例如日用品和食材分開）。`,
        });
    // Usage needs a whole year to judge.
    if (year) {
      for (const [path, count] of used) {
        const amount = sum([...(behind.get(path)?.values() ?? [])]);
        if (
          !UNCLEAR.test(path) &&
          path.includes('/') &&
          count <= 2 &&
          share(amount) < 1
        )
          checks.push({
            kind: 'tiny',
            category: path,
            share: share(amount),
            payees: top(path),
            message: `「${path}」一年只用了 ${count} 次；可以併入「${path.split('/')[0]}」或相近的子分類。`,
          });
      }
      const paths = db
        .prepare(
          "SELECT c.name, p.name AS parent FROM categories c LEFT JOIN categories p ON p.id=c.parentId WHERE c.workspace=? AND c.kind='expense' AND c.archived=0"
        )
        .all(workspace)
        .map((row) =>
          row.parent ? `${row.parent}/${row.name}` : String(row.name)
        );
      const unusedPath = (/** @type {string} */ path) =>
        ![...used.keys()].some(
          (key) => key === path || key.startsWith(`${path}/`)
        );
      // A wholly unused group is named once, not with each sub-category.
      const unused = paths.filter(
        (path) =>
          unusedPath(path) &&
          !(path.includes('/') && unusedPath(path.split('/')[0]))
      );
      if (unused.length)
        checks.push({
          kind: 'unused',
          category: unused.join('、'),
          share: 0,
          payees: [],
          message: `這 ${unused.length} 個分類整段期間都沒用到：${unused
            .map((path) => (path.includes('/') ? path : `${path}（整組）`))
            .join('、')}。不需要的可以封存，讓記帳時的選項少一點。`,
        });
    }
    return {
      period: year ? 'year' : 'month',
      at: text,
      currency: unit,
      total,
      previous,
      income: sum(now.income),
      categories,
      checks,
    };
  }
  return { reports, review };
}
