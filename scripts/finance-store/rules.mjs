// @ts-check
import { randomUUID } from 'node:crypto';
import { fail, text, uuid } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * Categorization rules by keyword.
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db' | 'ensureCategories' | 'rehash'>} deps
 */
export function createFinanceRules({ atomic, db, ensureCategories, rehash }) {
  // ---- Categorization rules ----
  /**
   * The workspace's rules, oldest first.
   *
   * @param {string} workspace
   */
  const ruleList = (workspace) =>
    db
      .prepare('SELECT * FROM rules WHERE workspace=? ORDER BY createdAt')
      .all(workspace);
  /**
   * The first rule whose keyword is in the payee or memo (case-insensitive).
   *
   * @param {FinanceRow[]} rules
   * @param {string} kind
   * @param {string | null} [payee]
   * @param {string | null} [memo]
   * @returns {string} the rule's category, or an empty string
   */
  function ruleFor(rules, kind, payee, memo) {
    const haystack = `${payee ?? ''}\n${memo ?? ''}`.toLowerCase();
    return (
      rules.find(
        (rule) =>
          (!rule.kind || rule.kind === kind) &&
          haystack.includes(rule.keyword.toLowerCase())
      )?.category ?? ''
    );
  }
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload `keyword`, `category` and `kind`
   */
  function createRule(workspace, payload) {
    const keyword = text(payload.keyword ?? '', 100, '關鍵字');
    const category = text(payload.category ?? '', 161, '分類');
    const kind = ['', 'income', 'expense'].includes(payload.kind ?? '')
      ? (payload.kind ?? '')
      : fail('類型無效');
    if (!keyword || !category) fail('請填寫關鍵字與分類');
    return atomic(() => {
      const id = randomUUID();
      db.prepare(
        'INSERT INTO rules(id,workspace,keyword,kind,category,createdAt) VALUES(?,?,?,?,?,?)'
      ).run(id, workspace, keyword, kind, category, new Date().toISOString());
      return db.prepare('SELECT * FROM rules WHERE id=?').get(id);
    });
  }
  /**
   * @param {string} workspace
   * @param {unknown} id rule ID, checked here
   */
  function deleteRule(workspace, id) {
    return atomic(() => {
      const row =
        db
          .prepare('SELECT * FROM rules WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這條規則', 404);
      db.prepare('DELETE FROM rules WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  /**
   * Categorizes uncategorized income and expenses by the rules.
   *
   * @param {string} workspace
   */
  function applyRules(workspace) {
    return atomic(() => {
      const rules = ruleList(workspace);
      if (!rules.length) return { updated: 0 };
      const rows = db
        .prepare(
          "SELECT * FROM transactions WHERE workspace=? AND deleted=0 AND kind IN ('income','expense') AND category IN ('','未分類') AND status!='reconciled'"
        )
        .all(workspace);
      let updated = 0;
      const now = new Date().toISOString();
      for (const row of rows) {
        if (
          db.prepare('SELECT 1 FROM splits WHERE transactionId=?').get(row.id)
        )
          continue;
        const category = ruleFor(rules, row.kind, row.payee, row.memo);
        if (!category) continue;
        db.prepare(
          'UPDATE transactions SET category=?,revision=revision+1,updatedAt=? WHERE id=?'
        ).run(category, now, row.id);
        rehash(row.id);
        ensureCategories(workspace, { kind: row.kind, category });
        updated++;
      }
      return { updated };
    });
  }
  return { ruleList, ruleFor, createRule, deleteRule, applyRules };
}
