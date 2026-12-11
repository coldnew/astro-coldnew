// @ts-check
import { randomUUID } from 'node:crypto';
import { currency, date, fail, moneyMinor, text, uuid } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * Savings goals: a target amount, an optional date, and progress from a
 * linked account's balance or an amount entered by hand.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'flag'>} deps
 */
export function createFinanceGoals({ account, atomic, db, flag }) {
  /**
   * The workspace's goals with `progress`: the linked account's balance (never
   * below zero) or the amount saved by hand.
   *
   * @param {string} workspace
   * @returns {FinanceRow[]}
   */
  const goalList = (workspace) =>
    db
      .prepare(
        `SELECT g.*, CASE WHEN g.accountId IS NULL THEN g.saved ELSE MAX(0, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0)) END AS progress FROM goals g LEFT JOIN accounts a ON a.id=g.accountId WHERE g.workspace=? ORDER BY g.archived, CASE WHEN g.targetDate='' THEN 1 ELSE 0 END, g.targetDate, g.createdAt`
      )
      .all(workspace);
  /**
   * @param {string} workspace
   * @param {string} id
   */
  const goal = (workspace, id) =>
    goalList(workspace).find((row) => row.id === id) ??
    fail('找不到這個目標', 404);
  /** @param {unknown} value */
  const targetDay = (value) =>
    value === undefined || value === null || value === '' ? '' : date(value);
  /**
   * @param {string} workspace
   * @param {unknown} value
   * @returns {FinanceRow | null}
   */
  const linkedAccount = (workspace, value) =>
    value === undefined || value === null || value === ''
      ? null
      : account(workspace, text(value, 80, '帳戶'));
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload `name`, `target`, `targetDate`, and
   *   either `accountId` or `currency` with `saved`
   */
  function createGoal(workspace, payload) {
    const name = text(payload.name ?? '', 80, '目標名稱');
    if (!name) fail('請填寫目標名稱');
    return atomic(() => {
      const linked = linkedAccount(workspace, payload.accountId);
      const unit = linked?.currency ?? currency(payload.currency ?? 'TWD');
      const target = moneyMinor(payload.target ?? '', unit);
      if (target <= 0) fail('目標金額必須大於 0');
      const saved = linked ? 0 : moneyMinor(payload.saved || '0', unit);
      const id = payload.id === undefined ? randomUUID() : uuid(payload.id);
      if (db.prepare('SELECT 1 FROM goals WHERE id=?').get(id))
        fail('目標 ID 已使用', 409);
      db.prepare(
        'INSERT INTO goals(id,workspace,name,currency,target,targetDate,accountId,saved,archived,createdAt) VALUES(?,?,?,?,?,?,?,?,0,?)'
      ).run(
        id,
        workspace,
        name,
        unit,
        target,
        targetDay(payload.targetDate),
        linked?.id ?? null,
        saved,
        new Date().toISOString()
      );
      return goal(workspace, id);
    });
  }
  /**
   * Name, target, date, saved amount, archive, and the linked account (in
   * the goal's currency; empty unlinks it).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   */
  function updateGoal(workspace, payload) {
    return atomic(() => {
      const row = goal(workspace, uuid(payload.id));
      const next = { ...row };
      if (payload.name !== undefined) {
        next.name = text(payload.name, 80, '目標名稱');
        if (!next.name) fail('請填寫目標名稱');
      }
      if (payload.target !== undefined) {
        next.target = moneyMinor(payload.target, row.currency);
        if (next.target <= 0) fail('目標金額必須大於 0');
      }
      if (payload.targetDate !== undefined)
        next.targetDate = targetDay(payload.targetDate);
      if (payload.accountId !== undefined) {
        const linked = linkedAccount(workspace, payload.accountId);
        if (linked && linked.currency !== row.currency)
          fail('帳戶幣別與目標不同');
        next.accountId = linked?.id ?? null;
      }
      if (payload.saved !== undefined)
        next.saved = moneyMinor(payload.saved || '0', row.currency);
      if (payload.archived !== undefined)
        next.archived = flag(payload.archived, '封存');
      db.prepare(
        'UPDATE goals SET name=?,target=?,targetDate=?,accountId=?,saved=?,archived=? WHERE id=?'
      ).run(
        next.name,
        next.target,
        next.targetDate,
        next.accountId,
        next.accountId ? 0 : next.saved,
        next.archived,
        row.id
      );
      return goal(workspace, row.id);
    });
  }
  /**
   * @param {string} workspace
   * @param {unknown} id goal ID, checked here
   */
  function deleteGoal(workspace, id) {
    return atomic(() => {
      const row = goal(workspace, uuid(id));
      db.prepare('DELETE FROM goals WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  return { goalList, createGoal, updateGoal, deleteGoal };
}
