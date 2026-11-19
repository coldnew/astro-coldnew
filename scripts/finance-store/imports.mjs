// @ts-check
import { randomUUID } from 'node:crypto';
import { CURRENCIES } from '../finance-currencies.mjs';
import { fail, moneyMinor, text, uuid } from './values.mjs';

/** @import { FinanceDeps, FinancePayload } from '../finance-types' */

/**
 * Statement imports: preview with duplicates, commit and undo.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'insertTransaction' | 'ruleFor' | 'ruleList'>} deps
 */
export function createFinanceImports({
  account,
  atomic,
  db,
  insertTransaction,
  ruleFor,
  ruleList,
}) {
  // ---- Statement imports ----
  /**
   * Marks rows that already exist in the account (same date, signed amount
   * and payee) so an import never records them twice.
   *
   * @param {string} workspace
   * @param {FinancePayload} preview `accountId` and the parsed `rows`
   */
  function previewImport(workspace, { accountId, rows }) {
    const target = account(workspace, text(accountId ?? '', 80, '帳戶'));
    const scale = CURRENCIES[target.currency];
    const existing = db
      .prepare(
        'SELECT t.date,t.payee,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0'
      )
      .all(target.id);
    /** @type {Map<string, number>} */
    const keys = new Map();
    for (const row of existing) {
      const key = `${row.date}|${row.amount}|${row.payee.trim()}`;
      keys.set(key, (keys.get(key) ?? 0) + 1);
    }
    /** @type {Map<string, number>} */
    const seen = new Map();
    return (Array.isArray(rows) ? rows : []).map((row) => {
      if (row.error) return { ...row, status: 'error' };
      let minor;
      try {
        minor = moneyMinor(String(row.amount), target.currency);
      } catch {
        return {
          ...row,
          status: 'error',
          error: `金額超過 ${target.currency} 的小數位數（${scale}）`,
        };
      }
      const signed = row.kind === 'expense' ? -minor : minor;
      const key = `${row.date}|${signed}|${String(row.payee ?? '').trim()}`;
      // A file can hold two identical rows; only copies beyond what the
      // account already has are new.
      const count = (seen.get(key) ?? 0) + 1;
      seen.set(key, count);
      return {
        ...row,
        status: count <= (keys.get(key) ?? 0) ? 'duplicate' : 'new',
      };
    });
  }
  /**
   * Records the new rows of a preview in one go (all or nothing).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload `accountId`, `rows` and `fileName`
   */
  function commitImport(workspace, { accountId, rows, fileName = '' }) {
    return atomic(() => {
      const target = account(workspace, text(accountId ?? '', 80, '帳戶'));
      const checked = previewImport(workspace, { accountId: target.id, rows });
      const bad = checked.find((row) => row.status === 'error');
      if (bad) fail(`第 ${bad.line} 列：${bad.error}，沒有匯入任何資料`);
      const fresh = checked.filter((row) => row.status === 'new');
      const rules = ruleList(workspace);
      if (!fresh.length) fail('沒有新的交易可以匯入（都已存在）');
      if (fresh.length > 5000) fail('一次最多匯入 5000 筆');
      const id = randomUUID();
      db.prepare(
        'INSERT INTO imports(id,workspace,accountId,fileName,createdAt) VALUES(?,?,?,?,?)'
      ).run(
        id,
        workspace,
        target.id,
        text(fileName, 200, '檔名'),
        new Date().toISOString()
      );
      for (const row of fresh) {
        const tx = insertTransaction(workspace, {
          id: randomUUID(),
          kind: row.kind,
          accountId: target.id,
          amount: String(row.amount),
          date: row.date,
          payee: row.payee ?? '',
          category:
            row.category ||
            ruleFor(rules, row.kind, row.payee, row.memo) ||
            '未分類',
          memo: row.memo ?? '',
          tags: row.tags ?? '',
        });
        db.prepare(
          'INSERT INTO import_rows(importId,transactionId) VALUES(?,?)'
        ).run(id, tx.id);
      }
      return {
        id,
        imported: fresh.length,
        skipped: checked.length - fresh.length,
      };
    });
  }
  /**
   * Removes an import's transactions, unless some were reconciled or linked.
   *
   * @param {string} workspace
   * @param {unknown} id checked here
   */
  function undoImport(workspace, id) {
    return atomic(() => {
      const batch =
        db
          .prepare('SELECT * FROM imports WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這次匯入', 404);
      const ids = db
        .prepare('SELECT transactionId FROM import_rows WHERE importId=?')
        .all(batch.id)
        .map((row) => row.transactionId);
      for (const txId of ids) {
        const tx = db
          .prepare('SELECT * FROM transactions WHERE id=?')
          .get(txId);
        if (tx?.status === 'reconciled')
          fail('這次匯入有已核對的交易，請先改回已結清再撤銷', 409);
        if (
          db
            .prepare('SELECT 1 FROM schedule_posts WHERE transactionId=?')
            .get(txId)
        )
          fail('這次匯入有交易已對應到帳單，請先取消對應', 409);
      }
      for (const txId of ids) {
        db.prepare('DELETE FROM import_rows WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM receipts WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM splits WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM postings WHERE transactionId=?').run(txId);
        db.prepare('DELETE FROM transactions WHERE id=?').run(txId);
      }
      db.prepare('DELETE FROM imports WHERE id=?').run(batch.id);
      return { removed: ids.length };
    });
  }
  /**
   * The latest 50 imports with their row counts.
   *
   * @param {string} workspace
   */
  function importList(workspace) {
    return db
      .prepare(
        'SELECT i.*, (SELECT COUNT(*) FROM import_rows r WHERE r.importId=i.id) AS count FROM imports i WHERE workspace=? ORDER BY createdAt DESC LIMIT 50'
      )
      .all(workspace);
  }
  return { previewImport, commitImport, undoImport, importList };
}
