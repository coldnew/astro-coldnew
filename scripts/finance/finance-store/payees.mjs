// @ts-check
import { fail, text } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * Payees: how often each is used and how much went to or came from it, and
 * renaming one (which merges it into a payee of the same name).
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db' | 'rehash'>} deps
 */
export function createFinancePayees({ atomic, db, rehash }) {
  /**
   * Payees of income and expenses, most used first, with totals per currency.
   *
   * @param {string} workspace
   */
  function payeeList(workspace) {
    /** @type {Map<string, { payee: string, uses: number, last: string, totals: { currency: string, expense: number, income: number }[] }>} */
    const payees = new Map();
    for (const row of db
      .prepare(
        "SELECT payee, COUNT(*) AS uses, MAX(date) AS last FROM transactions WHERE workspace=? AND deleted=0 AND payee!='' AND kind IN ('income','expense') GROUP BY payee"
      )
      .all(workspace))
      payees.set(row.payee, {
        payee: row.payee,
        uses: row.uses,
        last: row.last,
        totals: [],
      });
    for (const row of db
      .prepare(
        "SELECT t.payee, a.currency, SUM(CASE WHEN t.kind='expense' THEN -p.amount ELSE 0 END) AS expense, SUM(CASE WHEN t.kind='income' THEN p.amount ELSE 0 END) AS income FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.deleted=0 AND t.payee!='' AND t.kind IN ('income','expense') GROUP BY t.payee, a.currency ORDER BY a.currency"
      )
      .all(workspace))
      payees.get(row.payee)?.totals.push({
        currency: row.currency,
        expense: row.expense,
        income: row.income,
      });
    return [...payees.values()].sort(
      (a, b) =>
        b.uses - a.uses ||
        b.last.localeCompare(a.last) ||
        a.payee.localeCompare(b.payee)
    );
  }
  /**
   * Renames a payee on every transaction (deleted ones too, so a restore
   * keeps the new name) and schedule. Renaming to an existing payee merges
   * the two.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload `from` and `to`
   */
  function renamePayee(workspace, payload) {
    const from = text(payload.from ?? '', 200, '付款對象');
    const to = text(payload.to ?? '', 200, '新名稱').trim();
    if (!from || !to) fail('請填寫付款對象與新名稱');
    if (from === to) fail('新名稱與原本相同');
    return atomic(() => {
      const merged = Boolean(
        db
          .prepare('SELECT 1 FROM transactions WHERE workspace=? AND payee=?')
          .get(workspace, to)
      );
      /** @type {FinanceRow[]} */
      const rows = db
        .prepare('SELECT id FROM transactions WHERE workspace=? AND payee=?')
        .all(workspace, from);
      if (!rows.length) fail('找不到這個付款對象', 404);
      const now = new Date().toISOString();
      const update = db.prepare(
        'UPDATE transactions SET payee=?,revision=revision+1,updatedAt=? WHERE id=?'
      );
      for (const row of rows) {
        update.run(to, now, row.id);
        rehash(row.id);
      }
      const schedules = db
        .prepare('UPDATE schedules SET payee=? WHERE workspace=? AND payee=?')
        .run(to, workspace, from).changes;
      return { updated: rows.length, schedules: Number(schedules), merged };
    });
  }
  return { payeeList, renamePayee };
}
