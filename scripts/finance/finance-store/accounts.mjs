// @ts-check

import { logoSource } from '../finance-logos.mjs';
import { ACCOUNT_TYPES } from '../finance-source.mjs';
import { currency, fail, moneyMinor, text, uuid } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * Accounts: lookups shared by the ledger and account create, update and delete.
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db'>} deps
 */
export function createFinanceAccounts({ atomic, db }) {
  /**
   * The workspace's account with this ID (404 otherwise).
   *
   * @param {string} workspace
   * @param {string} id
   * @returns {FinanceRow}
   */
  const account = (workspace, id) =>
    db
      .prepare('SELECT * FROM accounts WHERE workspace=? AND id=?')
      .get(workspace, id) || fail('找不到這個工作區的帳戶', 404);
  /**
   * The workspace's transaction row with this ID (404 otherwise).
   *
   * @param {string} workspace
   * @param {unknown} id checked here
   * @returns {FinanceRow}
   */
  const transaction = (workspace, id) =>
    db
      .prepare('SELECT * FROM transactions WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個工作區的紀錄', 404);
  /**
   * A boolean request field as the 0/1 column value.
   *
   * @param {unknown} value
   * @param {string} name
   * @returns {number}
   */
  const flag = (value, name) =>
    typeof value === 'boolean' ? Number(value) : fail(`${name}格式無效`);
  /**
   * A sort position.
   *
   * @param {any} value request input, checked here
   * @returns {number}
   */
  const order = (value) =>
    Number.isSafeInteger(value) && Math.abs(value) <= 1e9
      ? value
      : fail('排序值無效');
  /**
   * @param {any} value request input, checked here
   * @returns {string}
   */
  const accountType = (value) =>
    ACCOUNT_TYPES.includes(value) ? value : fail('帳戶類型無效');
  /**
   * Creates an account; repeating the same request returns it again.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow}
   */
  function createAccount(workspace, payload) {
    const id = uuid(payload.id),
      name = text(payload.name, 80, '帳戶名稱'),
      unit = currency(payload.currency),
      type = accountType(payload.type ?? 'bank');
    if (!name) fail('請填寫帳戶名稱');
    const opening = moneyMinor(payload.opening ?? '0', unit, true);
    const creditLimit = moneyMinor(payload.creditLimit ?? '0', unit);
    const groupName = text(payload.groupName ?? '', 40, '帳戶群組');
    const logo = logoSource(payload.logo ?? '');
    return atomic(() => {
      const old = db.prepare('SELECT * FROM accounts WHERE id=?').get(id);
      if (old) {
        if (
          old.workspace === workspace &&
          old.name === name &&
          old.currency === unit &&
          old.opening === opening
        )
          return old;
        fail('帳戶 ID 已使用', 409);
      }
      if (
        db
          .prepare('SELECT 1 FROM accounts WHERE workspace=? AND name=?')
          .get(workspace, name)
      )
        fail('帳戶名稱已存在', 409);
      const sort =
        // An aggregate without GROUP BY always returns one row.
        /** @type {FinanceRow} */ (
          db
            .prepare('SELECT MAX(sort) AS sort FROM accounts WHERE workspace=?')
            .get(workspace)
        ).sort ?? 0;
      db.prepare(
        'INSERT INTO accounts(id,workspace,name,currency,opening,type,archived,sort,creditLimit,groupName,logo) VALUES(?,?,?,?,?,?,0,?,?,?,?)'
      ).run(
        id,
        workspace,
        name,
        unit,
        opening,
        type,
        sort + 1,
        creditLimit,
        groupName,
        logo
      );
      return account(workspace, id);
    });
  }
  /**
   * Name, type, opening balance, credit limit, group, archive and order; the
   * currency is fixed.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow}
   */
  function updateAccount(workspace, payload) {
    return atomic(() => {
      const row = account(workspace, text(payload.id, 80, '帳戶'));
      const next = { ...row };
      if (payload.name !== undefined) {
        next.name = text(payload.name, 80, '帳戶名稱');
        if (!next.name) fail('請填寫帳戶名稱');
        if (
          next.name !== row.name &&
          db
            .prepare('SELECT 1 FROM accounts WHERE workspace=? AND name=?')
            .get(workspace, next.name)
        )
          fail('帳戶名稱已存在', 409);
      }
      if (payload.type !== undefined) next.type = accountType(payload.type);
      if (payload.opening !== undefined)
        next.opening = moneyMinor(payload.opening, row.currency, true);
      if (payload.creditLimit !== undefined)
        next.creditLimit = moneyMinor(payload.creditLimit, row.currency);
      if (payload.archived !== undefined)
        next.archived = flag(payload.archived, '封存');
      if (payload.sort !== undefined) next.sort = order(payload.sort);
      if (payload.groupName !== undefined)
        next.groupName = text(payload.groupName, 40, '帳戶群組');
      if (payload.logo !== undefined) next.logo = logoSource(payload.logo);
      db.prepare(
        'UPDATE accounts SET name=?,type=?,opening=?,archived=?,sort=?,creditLimit=?,groupName=?,logo=? WHERE id=?'
      ).run(
        next.name,
        next.type,
        next.opening,
        next.archived,
        next.sort,
        next.creditLimit,
        next.groupName,
        next.logo,
        row.id
      );
      return account(workspace, row.id);
    });
  }
  /**
   * Only an account no transaction uses can be removed; others archive.
   *
   * @param {string} workspace
   * @param {unknown} id checked here
   */
  function deleteAccount(workspace, id) {
    return atomic(() => {
      const row = account(workspace, text(id, 80, '帳戶'));
      if (db.prepare('SELECT 1 FROM postings WHERE accountId=?').get(row.id))
        fail('這個帳戶已有交易，請改用封存', 409);
      // A goal saved in this account keeps its target, without the link.
      db.prepare('UPDATE goals SET accountId=NULL WHERE accountId=?').run(
        row.id
      );
      db.prepare('DELETE FROM accounts WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  return {
    account,
    transaction,
    flag,
    order,
    createAccount,
    updateAccount,
    deleteAccount,
  };
}
