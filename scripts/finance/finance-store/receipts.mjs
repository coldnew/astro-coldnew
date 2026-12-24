// @ts-check
import { text } from './values.mjs';

/** @import { FinanceDeps, FinancePayload } from '../finance-types' */

/**
 * Receipt files attached to transactions.
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db' | 'entry' | 'transaction'>} deps
 */
export function createFinanceReceipts({ atomic, db, entry, transaction }) {
  // ---- Receipts ----
  /**
   * Attaches a stored receipt file to a transaction (renames it when the
   * same file is attached again).
   *
   * @param {string} workspace
   * @param {{ transactionId: string, file: string, name: string, size: number }} receipt
   */
  function addReceipt(workspace, { transactionId, file, name, size }) {
    return atomic(() => {
      const tx = transaction(workspace, transactionId);
      db.prepare(
        'INSERT INTO receipts(transactionId,file,name,size,createdAt) VALUES(?,?,?,?,?) ON CONFLICT(transactionId,file) DO UPDATE SET name=excluded.name'
      ).run(
        tx.id,
        file,
        text(name, 200, '檔名') || file,
        size,
        new Date().toISOString()
      );
      return entry(workspace, tx.id);
    });
  }
  /**
   * Removes a receipt; says whether its file is still used elsewhere.
   *
   * @param {string} workspace
   * @param {FinancePayload} receipt `transactionId` and `file`
   */
  function removeReceipt(workspace, { transactionId, file }) {
    return atomic(() => {
      const tx = transaction(workspace, transactionId);
      db.prepare('DELETE FROM receipts WHERE transactionId=? AND file=?').run(
        tx.id,
        file
      );
      const used = Boolean(
        db.prepare('SELECT 1 FROM receipts WHERE file=?').get(file)
      );
      // Per-workspace receipt folders (finance:split) only care about this workspace.
      const usedHere = Boolean(
        db
          .prepare(
            'SELECT 1 FROM receipts r JOIN transactions t ON t.id=r.transactionId WHERE t.workspace=? AND r.file=?'
          )
          .get(tx.workspace, file)
      );
      return { used, usedHere };
    });
  }
  /**
   * Whether a receipt file belongs to this workspace.
   *
   * @param {string} workspace
   * @param {string} file
   */
  const receiptIn = (workspace, file) =>
    atomic(
      () =>
        Boolean(
          db
            .prepare(
              'SELECT 1 FROM receipts r JOIN transactions t ON t.id=r.transactionId WHERE t.workspace=? AND r.file=?'
            )
            .get(workspace, file)
        ),
      false
    );
  return { addReceipt, removeReceipt, receiptIn };
}
