import { randomUUID } from 'node:crypto';
import {
  currency,
  fail,
  financeMonth,
  moneyMinor,
  safe,
  text,
  uuid,
} from './values.mjs';

/** Monthly budgets with overrides and rollover, and the budget report. */
export function createFinanceBudgets({ atomic, db, flag }) {
  const monthText = (value) => financeMonth(value);
  const shiftMonth = (month, by) => {
    const [y, m] = month.split('-').map(Number);
    const at = new Date(Date.UTC(y, m - 1 + by, 1));
    return `${at.getUTCFullYear()}-${String(at.getUTCMonth() + 1).padStart(2, '0')}`;
  };
  /**
   * Sets a budget. A month is an override for that month only. Without a
   * month it is the default from `since` (this month) on; earlier months
   * keep the amount they had, so rollover history does not change.
   */
  function setBudget(workspace, payload) {
    const unit = currency(payload.currency ?? 'TWD');
    const category = text(payload.category ?? '', 161, '分類');
    const month = payload.month ? monthText(payload.month) : '';
    const amount = moneyMinor(payload.amount, unit);
    const now = new Date();
    const since = month
      ? month
      : payload.since
        ? monthText(payload.since)
        : `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    return atomic(() => {
      const defaults = db
        .prepare(
          "SELECT * FROM budgets WHERE workspace=? AND category=? AND currency=? AND month='' ORDER BY since"
        )
        .all(workspace, category, unit);
      const rollover =
        payload.rollover === undefined
          ? (defaults.at(-1)?.rollover ?? 0)
          : flag(payload.rollover, '結轉');
      const old = db
        .prepare(
          'SELECT * FROM budgets WHERE workspace=? AND category=? AND currency=? AND month=? AND since=?'
        )
        .get(workspace, category, unit, month, since);
      let id = old?.id;
      if (old)
        db.prepare('UPDATE budgets SET amount=?,rollover=? WHERE id=?').run(
          amount,
          rollover,
          old.id
        );
      else {
        id = randomUUID();
        db.prepare(
          'INSERT INTO budgets(id,workspace,category,currency,month,amount,rollover,since) VALUES(?,?,?,?,?,?,?,?)'
        ).run(id, workspace, category, unit, month, amount, rollover, since);
      }
      // Rollover belongs to the budget, not to one amount.
      if (!month)
        db.prepare(
          "UPDATE budgets SET rollover=? WHERE workspace=? AND category=? AND currency=? AND month=''"
        ).run(rollover, workspace, category, unit);
      return db.prepare('SELECT * FROM budgets WHERE id=?').get(id);
    });
  }
  function deleteBudget(workspace, id) {
    return atomic(() => {
      const row =
        db
          .prepare('SELECT * FROM budgets WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這個預算', 404);
      // A default goes with its whole history; an override alone.
      if (row.month) db.prepare('DELETE FROM budgets WHERE id=?').run(row.id);
      else
        db.prepare(
          "DELETE FROM budgets WHERE workspace=? AND category=? AND currency=? AND month=''"
        ).run(workspace, row.category, row.currency);
      return { id: row.id };
    });
  }
  /** Expense per category path (splits counted by line) in one month. */
  function spending(workspace, month, unit) {
    const byPath = new Map();
    const rows = db
      .prepare(
        `SELECT t.id,t.category,-p.amount AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.kind='expense' AND t.deleted=0 AND t.date LIKE ? AND a.currency=?`
      )
      .all(workspace, `${month}-%`, unit);
    for (const row of rows) {
      const splits = db
        .prepare('SELECT category,amount FROM splits WHERE transactionId=?')
        .all(row.id);
      for (const line of splits.length ? splits : [row])
        byPath.set(
          line.category,
          safe((byPath.get(line.category) ?? 0) + line.amount)
        );
    }
    return byPath;
  }
  const spentIn = (byPath, category) => {
    let sum = 0;
    for (const [path, amount] of byPath)
      if (!category || path === category || path.startsWith(`${category}/`))
        sum = safe(sum + amount);
    return sum;
  };
  /**
   * Each budgeted category's amount this month (override, else default),
   * what rolled over from earlier months, what was spent and what is left;
   * plus spending in categories without a budget.
   */
  function budgetReport(workspace, month, unit = 'TWD') {
    monthText(month);
    currency(unit);
    const rows = db
      .prepare('SELECT * FROM budgets WHERE workspace=? AND currency=?')
      .all(workspace, unit);
    const cache = new Map();
    const spentAt = (m) => {
      if (!cache.has(m)) cache.set(m, spending(workspace, m, unit));
      return cache.get(m);
    };
    const defaultsOf = (category) =>
      rows
        .filter((row) => row.category === category && row.month === '')
        .sort((x, y) => x.since.localeCompare(y.since));
    const effective = (category, m) => {
      const override = rows.find(
        (row) => row.category === category && row.month === m
      );
      if (override) return override.amount;
      const base = defaultsOf(category)
        .filter((row) => row.since <= m)
        .at(-1);
      return base ? base.amount : null;
    };
    const categories = [...new Set(rows.map((row) => row.category))];
    const lines = [];
    for (const category of categories) {
      const amount = effective(category, month);
      if (amount === null) continue;
      const history = defaultsOf(category);
      const base =
        history.filter((row) => row.since <= month).at(-1) ?? history[0];
      let carry = 0;
      if (base?.rollover)
        // Leftover (or overspend) of each earlier month since it began.
        for (
          let m = history[0].since, n = 0;
          m < month && n < 240;
          m = shiftMonth(m, 1), n++
        ) {
          const budget = effective(category, m) ?? 0;
          carry = safe(carry + budget - spentIn(spentAt(m), category));
        }
      const spent = spentIn(spentAt(month), category);
      lines.push({
        category,
        amount,
        carry,
        available: safe(amount + carry),
        spent,
        remaining: safe(amount + carry - spent),
        rollover: base?.rollover ?? 0,
        override: rows.some(
          (row) => row.category === category && row.month === month
        ),
        id: (
          rows.find(
            (row) => row.category === category && row.month === month
          ) ?? base
        ).id,
        defaultId: base?.id ?? null,
      });
    }
    lines.sort((a, b) =>
      a.category === ''
        ? -1
        : b.category === ''
          ? 1
          : a.category.localeCompare(b.category)
    );
    // Spending no budget covers (top-level categories).
    const covered = (path) =>
      categories.some(
        (category) =>
          category && (path === category || path.startsWith(`${category}/`))
      );
    const unbudgeted = new Map();
    for (const [path, amount] of spentAt(month))
      if (!covered(path)) {
        const top = path.split('/')[0];
        unbudgeted.set(top, safe((unbudgeted.get(top) ?? 0) + amount));
      }
    return {
      month,
      currency: unit,
      lines,
      total: spentIn(spentAt(month), ''),
      unbudgeted: [...unbudgeted]
        .map(([category, spent]) => ({ category, spent }))
        .sort((a, b) => b.spent - a.spent),
    };
  }
  return { monthText, shiftMonth, setBudget, deleteBudget, budgetReport };
}
