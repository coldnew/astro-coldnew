import { text } from './values.mjs';

/** Receipt files attached to transactions. */
export function createFinanceReceipts({ atomic, db, entry, transaction }) {
  // ---- Receipts ----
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
  /** Removes a receipt; says whether its file is still used elsewhere. */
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
      return { used };
    });
  }
  /** Whether a receipt file belongs to this workspace. */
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
