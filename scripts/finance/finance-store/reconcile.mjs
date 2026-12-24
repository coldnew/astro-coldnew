// @ts-check
import { randomUUID } from 'node:crypto';
import { date, fail, moneyMinor, safe, text } from './values.mjs';

/** @import { FinanceDeps, FinancePayload } from '../finance-types' */

/**
 * Reconciling an account against a statement balance.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'entry'>} deps
 */
export function createFinanceReconcile({ account, atomic, db, entry }) {
  // ---- Reconciliation against a statement ----
  /**
   * For an account up to a statement date: the cleared balance (opening +
   * cleared and reconciled transactions), the transactions still open, and
   * past reconciliations.
   *
   * @param {string} workspace
   * @param {string} accountId
   * @param {unknown} on statement date, checked here
   */
  function reconcileSummary(workspace, accountId, on) {
    const target = account(workspace, accountId);
    const day = date(on);
    const rows = db
      .prepare(
        `SELECT t.id,t.status,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0 AND t.date<=?`
      )
      .all(target.id, day);
    let cleared = target.opening;
    for (const row of rows)
      if (row.status !== 'uncleared') cleared = safe(cleared + row.amount);
    const open = db
      .prepare(
        `SELECT t.id FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0 AND t.date<=? AND t.status!='reconciled' ORDER BY t.date,t.createdAt`
      )
      .all(target.id, day)
      .map((row) => entry(workspace, row.id));
    return {
      account: target,
      date: day,
      cleared,
      entries: open,
      history: db
        .prepare(
          'SELECT * FROM reconciliations WHERE workspace=? AND accountId=? ORDER BY date DESC,createdAt DESC LIMIT 20'
        )
        .all(workspace, target.id),
    };
  }
  /**
   * Locks the cleared transactions once they match the statement balance.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload `accountId`, `date` and `balance`
   */
  function finishReconcile(workspace, payload) {
    return atomic(() => {
      const target = account(
        workspace,
        text(payload.accountId ?? '', 80, '帳戶')
      );
      const day = date(payload.date);
      const balance = moneyMinor(
        String(payload.balance ?? ''),
        target.currency,
        true
      );
      const summary = reconcileSummary(workspace, target.id, day);
      if (summary.cleared !== balance)
        fail('已結清餘額與對帳單不一致，請再核對', 409);
      const now = new Date().toISOString();
      let count = 0;
      for (const item of summary.entries)
        if (item.status === 'cleared') {
          db.prepare(
            "UPDATE transactions SET status='reconciled',revision=revision+1,updatedAt=? WHERE id=?"
          ).run(now, item.id);
          count++;
        }
      db.prepare(
        'INSERT INTO reconciliations(id,workspace,accountId,date,balance,createdAt) VALUES(?,?,?,?,?,?)'
      ).run(randomUUID(), workspace, target.id, day, balance, now);
      return { reconciled: count };
    });
  }
  return { reconcileSummary, finishReconcile };
}
