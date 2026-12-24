// @ts-check
import { randomUUID } from 'node:crypto';
import { CURRENCIES } from '../finance-currencies.mjs';
import { TRANSACTION_STATUSES } from '../finance-source.mjs';
import { date, digest, fail, moneyMinor, safe, text, uuid } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * One line of a split transaction, in minor units of the account currency.
 *
 * @typedef {{ category: string, amount: number, memo: string }} FinanceSplitLine
 */
/**
 * The canonical fields of a transaction, as checked by `record` (what the
 * de-duplication hash covers).
 *
 * @typedef {object} FinanceRecord
 * @property {string} id
 * @property {string} kind `income`, `expense` or `transfer`
 * @property {string} date `YYYY-MM-DD`
 * @property {string} payee
 * @property {string} category empty for transfers and split transactions
 * @property {string} memo
 * @property {string} pageId
 * @property {string} accountId
 * @property {string | null} toAccountId
 * @property {number} amount
 * @property {number} [toAmount] set for transfers across currencies
 * @property {FinanceSplitLine[]} [splits]
 */
/**
 * The categories a transaction uses: one `category`, or its split lines.
 *
 * @typedef {object} FinanceCategoryUse
 * @property {string} kind
 * @property {string} [category]
 * @property {{ category: string }[]} [splits]
 */
/**
 * A transaction row with its account, amount, splits and postings.
 *
 * @typedef {FinanceRow & {
 *   accountId: string,
 *   toAccountId: string | null,
 *   currency: string,
 *   amount: number,
 *   toCurrency: string | null,
 *   toAmount: number | null,
 *   tradeId: string | null,
 *   receipts: FinanceRow[],
 *   splits: FinanceRow[],
 *   postings: FinanceRow[],
 *   balance?: number | null,
 * }} FinanceEntry
 */

/**
 * Transactions: validation, postings and splits, edits, status and queries.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'tradeOf' | 'transaction'>} deps
 */
export function createFinanceTransactions({
  account,
  atomic,
  db,
  tradeOf,
  transaction,
}) {
  /**
   * Tags as one comma-separated string (a list or a comma-separated string).
   *
   * @param {unknown} value request input, checked here
   * @returns {string}
   */
  const tagList = (value) => {
    const list = (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((tag) => text(String(tag), 40, '標籤').replace(/,/g, ''))
      .filter(Boolean);
    const tags = [...new Set(list)].join(',');
    if (tags.length > 1000) fail('標籤太多');
    return tags;
  };
  /**
   * @param {any} value request input, checked here
   * @returns {string}
   */
  const statusOf = (value) =>
    TRANSACTION_STATUSES.includes(value) ? value : fail('交易狀態無效');
  /**
   * The canonical fields of a transaction (what the de-duplication hash
   * covers), checked against this workspace's accounts.
   *
   * @param {string} workspace
   * @param {string} id
   * @param {FinancePayload} payload
   * @param {string} pageId
   * @returns {FinanceRecord}
   */
  function record(workspace, id, payload, pageId) {
    const first = account(workspace, text(payload.accountId, 80, '帳戶'));
    const amount = moneyMinor(payload.amount, first.currency);
    if (amount <= 0) fail('金額必須大於零');
    const kind = payload.kind;
    if (!['income', 'expense', 'transfer'].includes(kind)) fail('交易類型無效');
    const other =
      kind === 'transfer'
        ? account(workspace, text(payload.toAccountId, 80, '轉入帳戶'))
        : null;
    if (other && other.id === first.id) fail('轉帳必須使用兩個不同的帳戶');
    // Across currencies, what arrived is given in the other currency.
    const toAmount =
      other && other.currency !== first.currency
        ? moneyMinor(payload.toAmount ?? '', other.currency)
        : null;
    if (toAmount !== null && toAmount <= 0) fail('轉入金額必須大於零');
    /** @type {FinanceSplitLine[] | null} */
    const splits =
      kind !== 'transfer' &&
      Array.isArray(payload.splits) &&
      payload.splits.length
        ? payload.splits.map((/** @type {any} request input */ split) => {
            const line = {
              category: text(split?.category ?? '', 161, '分割分類'),
              amount: moneyMinor(split?.amount, first.currency),
              memo: text(split?.memo ?? '', 2000, '分割說明'),
            };
            if (!line.category) fail('每個分割都需要分類');
            if (line.amount <= 0) fail('分割金額必須大於零');
            return line;
          })
        : null;
    if (splits) {
      if (splits.length < 2) fail('分割至少要兩行');
      if (safe(splits.reduce((sum, line) => sum + line.amount, 0)) !== amount)
        fail('分割金額合計必須等於交易金額');
    }
    return {
      id,
      kind,
      date: date(payload.date),
      payee: text(payload.payee ?? '', 200, '對象'),
      category:
        kind === 'transfer' || splits
          ? ''
          : text(payload.category ?? '', 161, '分類') || '未分類',
      memo: text(payload.memo ?? '', 2000, '說明'),
      pageId,
      accountId: first.id,
      toAccountId: other?.id ?? null,
      amount,
      ...(toAmount !== null ? { toAmount } : {}),
      ...(splits ? { splits } : {}),
    };
  }
  /**
   * Categories a transaction uses exist as rows ("父/子" makes both).
   *
   * @param {string} workspace
   * @param {FinanceCategoryUse} tx
   * @returns {void}
   */
  function ensureCategories(workspace, tx) {
    if (tx.kind === 'transfer') return;
    const paths = tx.splits
      ? tx.splits.map((split) => split.category)
      : [tx.category];
    for (const path of paths) {
      if (!path || path === '未分類') continue;
      const [top, sub] = path.split('/');
      if (!top || path.split('/').length > 2) continue;
      /**
       * @param {string} name
       * @param {string | null} parentId
       */
      const find = (name, parentId) =>
        db
          .prepare(
            'SELECT * FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=?'
          )
          .get(workspace, tx.kind, parentId, name);
      /**
       * @param {string} name
       * @param {string | null} parentId
       */
      const add = (name, parentId) => {
        const sort =
          // An aggregate (MAX) query always returns one row.
          /** @type {FinanceRow} */ (
            db
              .prepare(
                'SELECT MAX(sort) AS sort FROM categories WHERE workspace=? AND kind=?'
              )
              .get(workspace, tx.kind)
          ).sort ?? 0;
        db.prepare(
          "INSERT INTO categories(id,workspace,kind,name,parentId,icon,sort,archived) VALUES(?,?,?,?,?,'',?,0)"
        ).run(randomUUID(), workspace, tx.kind, name, parentId, sort + 1);
        return find(name, parentId);
      };
      // `add` inserts the category it then reads back, so a row is found.
      const parent = /** @type {FinanceRow} */ (
        find(top.trim(), null) ?? add(top.trim(), null)
      );
      if (sub?.trim() && !find(sub.trim(), parent.id))
        add(sub.trim(), parent.id);
    }
  }
  /**
   * Postings and split lines for a record, replacing any existing ones.
   *
   * @param {FinanceRecord} tx
   */
  function writeLines(tx) {
    db.prepare('DELETE FROM splits WHERE transactionId=?').run(tx.id);
    db.prepare('DELETE FROM postings WHERE transactionId=?').run(tx.id);
    const post = db.prepare('INSERT INTO postings VALUES(?,?,?)');
    post.run(
      tx.id,
      tx.accountId,
      tx.kind === 'income' ? tx.amount : -tx.amount
    );
    if (tx.toAccountId)
      post.run(tx.id, tx.toAccountId, tx.toAmount ?? tx.amount);
    for (const [line, split] of (tx.splits ?? []).entries())
      db.prepare(
        'INSERT INTO splits(transactionId,line,category,amount,memo) VALUES(?,?,?,?,?)'
      ).run(tx.id, line, split.category, split.amount, split.memo);
  }
  /**
   * Recomputes the stored hash from the transaction as it is now.
   *
   * @param {string} id an existing transaction
   * @returns {void}
   */
  function rehash(id) {
    // Callers pass the id of a transaction they have just read or written.
    const tx = /** @type {FinanceRow} */ (
      db.prepare('SELECT * FROM transactions WHERE id=?').get(id)
    );
    const postings = db
      .prepare(
        'SELECT p.*,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=?'
      )
      .all(id);
    const splits = db
      .prepare('SELECT * FROM splits WHERE transactionId=? ORDER BY line')
      .all(id);
    // Every transaction is written with its postings (a transfer with one
    // negative and one positive posting), so `first` is found.
    const first = /** @type {FinanceRow} */ (
      tx.kind === 'transfer' ? postings.find((p) => p.amount < 0) : postings[0]
    );
    const other =
      tx.kind === 'transfer' ? postings.find((p) => p.amount > 0) : null;
    const value = {
      id: tx.id,
      kind: tx.kind,
      date: tx.date,
      payee: tx.payee,
      category: tx.category,
      memo: tx.memo,
      pageId: tx.pageId,
      accountId: first.accountId,
      toAccountId: other?.accountId ?? null,
      amount: Math.abs(first.amount),
      ...(tx.kind === 'trade' ? { direction: Math.sign(first.amount) } : {}),
      ...(other && other.currency !== first.currency
        ? { toAmount: other.amount }
        : {}),
      ...(splits.length
        ? {
            splits: splits.map(({ category, amount, memo }) => ({
              category,
              amount,
              memo,
            })),
          }
        : {}),
    };
    db.prepare('UPDATE transactions SET requestHash=? WHERE id=?').run(
      digest(value),
      id
    );
  }
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @param {string} [pageId]
   * @returns {FinanceEntry}
   */
  function createTransaction(workspace, payload, pageId = '') {
    return atomic(() => insertTransaction(workspace, payload, pageId));
  }
  /**
   * The body of createTransaction, for use inside another atomic write.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @param {string} [pageId]
   * @returns {FinanceEntry}
   */
  function insertTransaction(workspace, payload, pageId = '') {
    {
      const id = uuid(payload.id);
      const tx = record(workspace, id, payload, pageId);
      const hash = digest(tx);
      const old = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
      if (old) {
        if (old.workspace === workspace && old.requestHash === hash)
          return entry(workspace, id);
        fail('紀錄 ID 已使用，請勿重複入帳', 409);
      }
      const now = new Date().toISOString();
      db.prepare(
        'INSERT INTO transactions(id,workspace,kind,date,payee,category,memo,pageId,requestHash,createdAt,status,tags,updatedAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        tx.kind,
        tx.date,
        tx.payee,
        tx.category,
        tx.memo,
        pageId,
        hash,
        now,
        statusOf(payload.status ?? 'uncleared'),
        tagList(payload.tags),
        now
      );
      writeLines(tx);
      ensureCategories(workspace, tx);
      return entry(workspace, id);
    }
  }
  /**
   * Edits a transaction in place (revision-checked). Fields left out keep
   * their value; the note link stays unless `pageId` is given.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceEntry}
   */
  function updateTransaction(workspace, payload) {
    return atomic(() => {
      const current = entry(workspace, payload.id);
      if (
        !Number.isInteger(payload.revision) ||
        current.revision !== payload.revision
      )
        fail('紀錄已變更，請重新載入', 409);
      if (current.deleted) fail('請先還原這筆紀錄再編輯', 409);
      if (current.kind === 'trade' || tradeOf(current.id))
        fail('這筆交易屬於投資紀錄，請在「投資」修改', 409);

      const scale = CURRENCIES[current.currency];
      const amountText = (/** @type {number} */ minor) =>
        scale ? (minor / 10 ** scale).toFixed(scale) : String(minor);
      const merged = {
        kind: current.kind,
        date: current.date,
        payee: current.payee,
        category: current.category,
        memo: current.memo,
        accountId: current.accountId,
        toAccountId: current.toAccountId,
        amount: amountText(current.amount),
        ...(current.toCurrency && current.toCurrency !== current.currency
          ? {
              toAmount: (() => {
                const toScale = CURRENCIES[current.toCurrency];
                // `toCurrency` comes from the receiving posting, which also
                // gives `toAmount`, so it is set here.
                // biome-ignore format: keep the cast on its operand
                return toScale
                  ? (/** @type {number} */ (current.toAmount) / 10 ** toScale).toFixed(toScale)
                  : String(current.toAmount);
              })(),
            }
          : {}),
        splits: current.splits.map((split) => ({
          ...split,
          amount: amountText(split.amount),
        })),
        ...payload,
      };
      // Choosing a category ends a split, unless new lines are given.
      if (payload.category !== undefined && payload.splits === undefined)
        merged.splits = [];
      const tx = record(
        workspace,
        current.id,
        merged,
        payload.pageId === undefined
          ? current.pageId
          : text(payload.pageId, 2048, '筆記')
      );
      // A reconciled transaction keeps what the statement confirmed.
      const staysReconciled =
        current.status === 'reconciled' &&
        (payload.status === undefined || payload.status === 'reconciled');
      if (
        staysReconciled &&
        (tx.kind !== current.kind ||
          tx.date !== current.date ||
          tx.amount !== current.amount ||
          tx.accountId !== current.accountId ||
          (tx.toAccountId ?? null) !== (current.toAccountId ?? null) ||
          (tx.toAmount ?? null) !==
            (current.toCurrency && current.toCurrency !== current.currency
              ? current.toAmount
              : null))
      )
        fail('已核對的交易不能改金額、帳戶、日期或類型；請先改回已結清', 409);
      db.prepare(
        'UPDATE transactions SET kind=?,date=?,payee=?,category=?,memo=?,pageId=?,status=?,tags=?,revision=revision+1,updatedAt=? WHERE id=?'
      ).run(
        tx.kind,
        tx.date,
        tx.payee,
        tx.category,
        tx.memo,
        tx.pageId,
        payload.status === undefined
          ? current.status
          : statusOf(payload.status),
        payload.tags === undefined ? current.tags : tagList(payload.tags),
        new Date().toISOString(),
        current.id
      );
      writeLines(tx);
      ensureCategories(workspace, tx);
      rehash(current.id);
      return entry(workspace, current.id);
    });
  }
  /**
   * Status for many transactions at once (reconciling, bulk edits).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {{ updated: number }}
   */
  function setStatus(workspace, payload) {
    return atomic(() => {
      const status = statusOf(payload.status);
      const ids = Array.isArray(payload.ids) ? payload.ids : [];
      if (!ids.length || ids.length > 5000) fail('請選擇 1–5000 筆紀錄');
      const now = new Date().toISOString();
      for (const id of ids) {
        transaction(workspace, id);
        db.prepare(
          'UPDATE transactions SET status=?,revision=revision+1,updatedAt=? WHERE id=?'
        ).run(status, now, id);
      }
      return { updated: ids.length };
    });
  }
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow}
   */
  function setDeleted(workspace, payload) {
    return atomic(() => {
      const row = transaction(workspace, payload.id);
      if (
        !Number.isInteger(payload.revision) ||
        row.revision !== payload.revision
      )
        fail('紀錄已變更，請重新載入', 409);
      if (typeof payload.deleted !== 'boolean') fail('刪除狀態無效');
      if (row.kind === 'trade' || tradeOf(row.id))
        fail('這筆交易屬於投資紀錄，請在「投資」刪除', 409);
      db.prepare(
        'UPDATE transactions SET deleted=?,revision=revision+1,updatedAt=? WHERE id=?'
      ).run(Number(payload.deleted), new Date().toISOString(), row.id);
      return transaction(workspace, row.id);
    });
  }
  /**
   * A transaction with its account, amount, splits and postings.
   *
   * @param {string} workspace
   * @param {string} id
   * @returns {FinanceEntry}
   */
  function entry(workspace, id) {
    const tx = transaction(workspace, id);
    const postings = db
      .prepare(
        'SELECT p.*,a.name,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=? ORDER BY amount'
      )
      .all(tx.id);
    // Every transaction is written with its postings (a transfer with one
    // negative and one positive posting), so `first` is found.
    const first = /** @type {FinanceRow} */ (
      tx.kind === 'transfer' ? postings.find((p) => p.amount < 0) : postings[0]
    );
    const other =
      tx.kind === 'transfer' ? postings.find((p) => p.amount > 0) : null;
    return {
      ...tx,
      accountId: first.accountId,
      toAccountId: other?.accountId ?? null,
      currency: first.currency,
      amount: Math.abs(first.amount),
      toCurrency: other?.currency ?? null,
      toAmount: other ? other.amount : null,
      // Set when an investment record owns this transaction.
      tradeId: tradeOf(tx.id)?.id ?? null,
      receipts: db
        .prepare(
          'SELECT file,name,size,createdAt FROM receipts WHERE transactionId=? ORDER BY createdAt'
        )
        .all(tx.id),
      splits: db
        .prepare(
          'SELECT line,category,amount,memo FROM splits WHERE transactionId=? ORDER BY line'
        )
        .all(tx.id),
      postings,
    };
  }
  /**
   * Transactions matching the filters, newest first. With a single
   * account, each row carries the account's balance after it.
   *
   * @param {string} workspace
   * @param {FinancePayload} [filters] request query, checked field by field
   * @returns {{ entries: FinanceEntry[], more: boolean }}
   */
  function query(workspace, filters = {}) {
    const where = ['t.workspace=?'];
    const args = [workspace];
    if (!filters.deleted) where.push('t.deleted=0');
    if (filters.from) {
      where.push('t.date>=?');
      args.push(date(filters.from));
    }
    if (filters.to) {
      where.push('t.date<=?');
      args.push(date(filters.to));
    }
    if (filters.kind) {
      if (!['income', 'expense', 'transfer'].includes(filters.kind))
        fail('交易類型無效');
      where.push('t.kind=?');
      args.push(filters.kind);
    }
    if (filters.status) {
      where.push('t.status=?');
      args.push(statusOf(filters.status));
    }
    if (filters.accountId) {
      account(workspace, filters.accountId);
      where.push(
        'EXISTS (SELECT 1 FROM postings p WHERE p.transactionId=t.id AND p.accountId=?)'
      );
      args.push(filters.accountId);
    }
    if (filters.category) {
      const path = text(filters.category, 161, '分類');
      where.push(
        '(t.category=? OR t.category LIKE ? OR EXISTS (SELECT 1 FROM splits s WHERE s.transactionId=t.id AND (s.category=? OR s.category LIKE ?)))'
      );
      args.push(path, `${path}/%`, path, `${path}/%`);
    }
    if (filters.tag) {
      where.push("(','||t.tags||',') LIKE ?");
      args.push(`%,${text(filters.tag, 40, '標籤')},%`);
    }
    if (filters.pageId) {
      where.push('t.pageId=?');
      args.push(text(filters.pageId, 2048, '筆記'));
    }
    if (filters.payee) {
      where.push('t.payee=?');
      args.push(text(filters.payee, 200, '對象'));
    }
    if (filters.text) {
      const needle = `%${text(filters.text, 200, '搜尋').replace(/[%_]/g, '')}%`;
      where.push(
        '(t.payee LIKE ? OR t.memo LIKE ? OR t.category LIKE ? OR t.tags LIKE ?)'
      );
      args.push(needle, needle, needle, needle);
    }
    const limit = Math.min(Math.max(Number(filters.limit) || 500, 1), 5000);
    const ids = db
      .prepare(
        `SELECT t.id FROM transactions t WHERE ${where.join(' AND ')} ORDER BY t.date DESC,t.createdAt DESC LIMIT ?`
      )
      .all(...args, limit + 1);
    const entries = ids.slice(0, limit).map((row) => entry(workspace, row.id));
    if (filters.accountId) {
      // Balance after each row: everything up to it, opening included.
      const opening = account(workspace, filters.accountId).opening;
      const all = db
        .prepare(
          'SELECT t.id,p.amount FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=? AND t.deleted=0 ORDER BY t.date,t.createdAt'
        )
        .all(filters.accountId);
      const after = new Map();
      let balance = opening;
      for (const row of all) {
        balance = safe(balance + row.amount);
        after.set(row.id, balance);
      }
      for (const item of entries)
        item.balance = after.has(item.id) ? after.get(item.id) : null;
    }
    return { entries, more: ids.length > limit };
  }
  return {
    tagList,
    ensureCategories,
    rehash,
    createTransaction,
    insertTransaction,
    updateTransaction,
    setStatus,
    setDeleted,
    entry,
    query,
  };
}
