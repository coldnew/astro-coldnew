import { createHash, randomUUID } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { ContentError } from './content-store.mjs';
import {
  ACCOUNT_TYPES,
  createFinanceSource,
  TRANSACTION_STATUSES,
} from './finance-source.mjs';

export const FINANCE_SCHEMA_VERSION = 12;
/** Public daily rates (no key); terms ask for attribution in the UI. */
export const RATE_SOURCE =
  // Tests point this at a local server.
  process.env.FINANCE_RATE_SOURCE || 'https://open.er-api.com/v6/latest/';

import { CURRENCIES } from './finance-currencies.mjs';

export { CURRENCIES };

const fail = (message, status = 400) => {
  throw new ContentError(message, status);
};
const text = (value, max, name) => {
  if (typeof value !== 'string' || value.length > max) fail(`${name}格式無效`);
  return value.trim();
};
const currency = (value) =>
  Object.hasOwn(CURRENCIES, value) ? value : fail('不支援的幣別');
export function moneyMinor(value, unit, signed = false) {
  const scale = CURRENCIES[currency(unit)];
  if (
    typeof value !== 'string' ||
    !new RegExp(
      `^${signed ? '-?' : ''}\\d{1,12}(?:\\.\\d{1,${scale || 1}})?$`
    ).test(value)
  )
    fail('金額請使用正確的小數字串');
  const negative = value.startsWith('-');
  const [whole, decimals = ''] = value.replace('-', '').split('.');
  if (decimals.length > scale) fail('金額小數位數超出幣別精度');
  const result =
    Number(whole) * 10 ** scale + Number(decimals.padEnd(scale, '0'));
  if (!Number.isSafeInteger(result) || result > 1e12) fail('金額超出支援範圍');
  return negative ? -result : result;
}
const date = (value) => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  )
    fail('日期無效');
  return value;
};
export const financeMonth = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    fail('月份格式必須為 YYYY-MM');
  return value;
};
const uuid = (value) =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
    ? value
    : fail('紀錄 ID 無效');
const safe = (value) =>
  Number.isSafeInteger(value) ? value : fail('加總金額超出安全範圍');
const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function createFinanceStore(root) {
  root = await realpath(root);
  const directory = path.join(root, 'data');
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)) !== directory) fail('財務資料目錄不可為連結');
  const file = path.join(directory, 'finance.sqlite');
  try {
    if ((await realpath(file)) !== file) fail('財務資料庫不可為連結');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
  const db = new DatabaseSync(file, { timeout: 5000 });
  let source;
  const atomic = (operation, write = true) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      if (source) source.refresh(db);
      const result = operation();
      if (source && write) source.persist(db);
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  };
  async function backupCurrent() {
    const folder = path.join(root, 'backups');
    await mkdir(folder, { recursive: true });
    if ((await realpath(folder)) !== folder) fail('備份目錄不可為連結');
    const target = path.join(
      folder,
      `finance-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}.sqlite`
    );
    await backup(db, target);
    return target;
  }
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL;');
    const version = db.prepare('PRAGMA user_version').get().user_version;
    if (version > FINANCE_SCHEMA_VERSION)
      fail('財務資料庫版本較新，請更新伺服器', 409);
    if (version > 0 && version < 3) {
      const count = [
        'accounts',
        'transactions',
        'watchlist',
        'market_sync',
      ].reduce(
        (total, table) =>
          total +
          db.prepare(`SELECT count(*) AS count FROM ${table}`).get().count,
        0
      );
      if (count) await backupCurrent();
    }
    let rebuildAccounts = false;
    let rebuildTransactions = false;
    atomic(() => {
      const indexedVersion = db
        .prepare('PRAGMA user_version')
        .get().user_version;
      if (indexedVersion > FINANCE_SCHEMA_VERSION)
        fail('財務資料庫版本較新，請更新伺服器', 409);
      if (indexedVersion === 0)
        db.exec(`
      CREATE TABLE accounts (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL CHECK(currency IN ('TWD','USD','JPY')), opening INTEGER NOT NULL, UNIQUE(workspace,name));
      CREATE TABLE transactions (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('income','expense','transfer')), date TEXT NOT NULL, payee TEXT NOT NULL, category TEXT NOT NULL, memo TEXT NOT NULL, pageId TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)), requestHash TEXT NOT NULL, createdAt TEXT NOT NULL);
      CREATE TABLE postings (transactionId TEXT NOT NULL REFERENCES transactions(id), accountId TEXT NOT NULL REFERENCES accounts(id), amount INTEGER NOT NULL CHECK(amount != 0), PRIMARY KEY(transactionId,accountId));
      CREATE INDEX transactions_workspace_date ON transactions(workspace,date);
      CREATE INDEX accounts_workspace ON accounts(workspace);
      CREATE TABLE watchlist (workspace TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', priceMinor INTEGER, tradeDate TEXT, fetchedAt TEXT, PRIMARY KEY(workspace,symbol));
      CREATE TABLE market_sync (workspace TEXT PRIMARY KEY, attemptedAt TEXT NOT NULL, error TEXT, succeededAt TEXT);
      PRAGMA user_version=1;
    `);
      if (indexedVersion < 2)
        db.exec(
          'ALTER TABLE watchlist ADD COLUMN active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)); PRAGMA user_version=2;'
        );
      if (indexedVersion < 3)
        db.exec(
          'CREATE TABLE IF NOT EXISTS finance_source_state(id INTEGER PRIMARY KEY CHECK(id=1),digest TEXT NOT NULL); PRAGMA user_version=3;'
        );
      if (indexedVersion < 4) {
        // The index is rebuilt from the source right after; new columns
        // only need defaults for the moment in between. Columns that are
        // already there are left alone.
        const columns = (table) =>
          new Set(
            db
              .prepare(`PRAGMA table_info(${table})`)
              .all()
              .map((row) => row.name)
          );
        const add = (table, column, definition) => {
          if (!columns(table).has(column))
            db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
        };
        add('accounts', 'type', "TEXT NOT NULL DEFAULT 'bank'");
        add('accounts', 'archived', 'INTEGER NOT NULL DEFAULT 0');
        add('accounts', 'sort', 'INTEGER NOT NULL DEFAULT 0');
        add('transactions', 'status', "TEXT NOT NULL DEFAULT 'uncleared'");
        add('transactions', 'tags', "TEXT NOT NULL DEFAULT ''");
        add('transactions', 'updatedAt', "TEXT NOT NULL DEFAULT ''");
        db.exec(`
          CREATE TABLE IF NOT EXISTS categories (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('income','expense')), name TEXT NOT NULL, parentId TEXT, icon TEXT NOT NULL DEFAULT '', sort INTEGER NOT NULL DEFAULT 0, archived INTEGER NOT NULL DEFAULT 0);
          CREATE INDEX IF NOT EXISTS categories_workspace ON categories(workspace);
          CREATE TABLE IF NOT EXISTS splits (transactionId TEXT NOT NULL REFERENCES transactions(id), line INTEGER NOT NULL, category TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0), memo TEXT NOT NULL DEFAULT '', PRIMARY KEY(transactionId,line));
          PRAGMA user_version=4;
        `);
      }
      if (indexedVersion < 5)
        db.exec(`
          CREATE TABLE IF NOT EXISTS budgets (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, category TEXT NOT NULL, currency TEXT NOT NULL, month TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount >= 0), rollover INTEGER NOT NULL DEFAULT 0, since TEXT NOT NULL, UNIQUE(workspace,category,currency,month,since));
          PRAGMA user_version=5;
        `);
      if (indexedVersion < 6)
        db.exec(`
          CREATE TABLE IF NOT EXISTS schedules (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL, payee TEXT NOT NULL, category TEXT NOT NULL, memo TEXT NOT NULL, tags TEXT NOT NULL, accountId TEXT NOT NULL, toAccountId TEXT, amount INTEGER NOT NULL, frequency TEXT NOT NULL, interval INTEGER NOT NULL, startDate TEXT NOT NULL, endDate TEXT NOT NULL, autoPost INTEGER NOT NULL, active INTEGER NOT NULL);
          CREATE TABLE IF NOT EXISTS schedule_posts (scheduleId TEXT NOT NULL, date TEXT NOT NULL, transactionId TEXT NOT NULL, PRIMARY KEY(scheduleId,date));
          PRAGMA user_version=6;
        `);
      if (indexedVersion < 7) {
        db.exec(`
          CREATE TABLE IF NOT EXISTS settings (workspace TEXT PRIMARY KEY, baseCurrency TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS rates (workspace TEXT NOT NULL, base TEXT NOT NULL, currency TEXT NOT NULL, date TEXT NOT NULL, rate TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', PRIMARY KEY(workspace,base,currency,date));
          PRAGMA user_version=7;
        `);
        rebuildAccounts = true;
      }
      if (indexedVersion < 8)
        db.exec(`
          CREATE TABLE IF NOT EXISTS trades (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, accountId TEXT NOT NULL, symbol TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', date TEXT NOT NULL, kind TEXT NOT NULL, quantity TEXT NOT NULL, price TEXT NOT NULL, amount INTEGER NOT NULL, fee INTEGER NOT NULL, transactionId TEXT NOT NULL, memo TEXT NOT NULL DEFAULT '', createdAt TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS prices (workspace TEXT NOT NULL, symbol TEXT NOT NULL, date TEXT NOT NULL, price TEXT NOT NULL, source TEXT NOT NULL DEFAULT '', PRIMARY KEY(workspace,symbol,date));
          PRAGMA user_version=8;
        `);
      if (indexedVersion < 8) rebuildTransactions = true;
      if (indexedVersion < 9)
        db.exec(`
          CREATE TABLE IF NOT EXISTS reconciliations (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, accountId TEXT NOT NULL, date TEXT NOT NULL, balance INTEGER NOT NULL, createdAt TEXT NOT NULL);
          PRAGMA user_version=9;
        `);
      if (indexedVersion < 10)
        db.exec(`
          CREATE TABLE IF NOT EXISTS imports (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, accountId TEXT NOT NULL, fileName TEXT NOT NULL, createdAt TEXT NOT NULL);
          CREATE TABLE IF NOT EXISTS import_rows (importId TEXT NOT NULL, transactionId TEXT NOT NULL, PRIMARY KEY(importId,transactionId));
          PRAGMA user_version=10;
        `);
      if (indexedVersion < 11)
        db.exec(`
          CREATE TABLE IF NOT EXISTS receipts (transactionId TEXT NOT NULL, file TEXT NOT NULL, name TEXT NOT NULL, size INTEGER NOT NULL, createdAt TEXT NOT NULL, PRIMARY KEY(transactionId,file));
          PRAGMA user_version=11;
        `);
      if (indexedVersion < 12)
        db.exec(`
          CREATE TABLE IF NOT EXISTS rules (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, keyword TEXT NOT NULL, kind TEXT NOT NULL DEFAULT '', category TEXT NOT NULL, createdAt TEXT NOT NULL);
          PRAGMA user_version=12;
        `);
    });
    if (rebuildTransactions) {
      // The `trade` kind: copy transactions to a table whose CHECK allows it.
      db.exec('PRAGMA foreign_keys=OFF');
      try {
        db.exec(`
          BEGIN IMMEDIATE;
          CREATE TABLE transactions_v8 (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('income','expense','transfer','trade')), date TEXT NOT NULL, payee TEXT NOT NULL, category TEXT NOT NULL, memo TEXT NOT NULL, pageId TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1, deleted INTEGER NOT NULL DEFAULT 0 CHECK(deleted IN (0,1)), requestHash TEXT NOT NULL, createdAt TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'uncleared', tags TEXT NOT NULL DEFAULT '', updatedAt TEXT NOT NULL DEFAULT '');
          INSERT INTO transactions_v8 SELECT id,workspace,kind,date,payee,category,memo,pageId,revision,deleted,requestHash,createdAt,status,tags,updatedAt FROM transactions;
          DROP TABLE transactions;
          ALTER TABLE transactions_v8 RENAME TO transactions;
          CREATE INDEX IF NOT EXISTS transactions_workspace_date ON transactions(workspace,date);
          COMMIT;
        `);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        db.exec('PRAGMA foreign_keys=ON');
      }
    }
    if (rebuildAccounts) {
      // More currencies: the old accounts table had a CHECK on three
      // currencies. SQLite cannot drop it, so the table is copied (rows
      // kept) with foreign keys off for this one statement batch.
      db.exec('PRAGMA foreign_keys=OFF');
      try {
        db.exec(`
          BEGIN IMMEDIATE;
          CREATE TABLE accounts_v7 (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL, opening INTEGER NOT NULL, type TEXT NOT NULL DEFAULT 'bank', archived INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, UNIQUE(workspace,name));
          INSERT INTO accounts_v7(id,workspace,name,currency,opening,type,archived,sort) SELECT id,workspace,name,currency,opening,type,archived,sort FROM accounts;
          DROP TABLE accounts;
          ALTER TABLE accounts_v7 RENAME TO accounts;
          CREATE INDEX IF NOT EXISTS accounts_workspace ON accounts(workspace);
          COMMIT;
        `);
      } catch (error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        db.exec('PRAGMA foreign_keys=ON');
      }
    }
    const files = createFinanceSource(root);
    atomic(() => files.initialize(db, { legacy: version > 0 && version < 3 }));
    source = files;
  } catch (error) {
    db.close();
    throw error;
  }
  const account = (workspace, id) =>
    db
      .prepare('SELECT * FROM accounts WHERE workspace=? AND id=?')
      .get(workspace, id) || fail('找不到這個工作區的帳戶', 404);
  const transaction = (workspace, id) =>
    db
      .prepare('SELECT * FROM transactions WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個工作區的紀錄', 404);
  const flag = (value, name) =>
    typeof value === 'boolean' ? Number(value) : fail(`${name}格式無效`);
  const order = (value) =>
    Number.isSafeInteger(value) && Math.abs(value) <= 1e9
      ? value
      : fail('排序值無效');
  const accountType = (value) =>
    ACCOUNT_TYPES.includes(value) ? value : fail('帳戶類型無效');
  function createAccount(workspace, payload) {
    const id = uuid(payload.id),
      name = text(payload.name, 80, '帳戶名稱'),
      unit = currency(payload.currency),
      type = accountType(payload.type ?? 'bank');
    if (!name) fail('請填寫帳戶名稱');
    const opening = moneyMinor(payload.opening ?? '0', unit, true);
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
        db
          .prepare('SELECT MAX(sort) AS sort FROM accounts WHERE workspace=?')
          .get(workspace).sort ?? 0;
      db.prepare(
        'INSERT INTO accounts(id,workspace,name,currency,opening,type,archived,sort) VALUES(?,?,?,?,?,?,0,?)'
      ).run(id, workspace, name, unit, opening, type, sort + 1);
      return account(workspace, id);
    });
  }
  /** Name, type, opening balance, archive and order; the currency is fixed. */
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
      if (payload.archived !== undefined)
        next.archived = flag(payload.archived, '封存');
      if (payload.sort !== undefined) next.sort = order(payload.sort);
      db.prepare(
        'UPDATE accounts SET name=?,type=?,opening=?,archived=?,sort=? WHERE id=?'
      ).run(
        next.name,
        next.type,
        next.opening,
        next.archived,
        next.sort,
        row.id
      );
      return account(workspace, row.id);
    });
  }
  /** Only an account no transaction uses can be removed; others archive. */
  function deleteAccount(workspace, id) {
    return atomic(() => {
      const row = account(workspace, text(id, 80, '帳戶'));
      if (db.prepare('SELECT 1 FROM postings WHERE accountId=?').get(row.id))
        fail('這個帳戶已有交易，請改用封存', 409);
      db.prepare('DELETE FROM accounts WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }

  const category = (workspace, id) =>
    db
      .prepare('SELECT * FROM categories WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個分類', 404);
  /** "父/子" for a sub-category, as stored on transactions. */
  const categoryPath = (row) => {
    if (!row.parentId) return row.name;
    const parent = db
      .prepare('SELECT name FROM categories WHERE id=?')
      .get(row.parentId);
    return `${parent.name}/${row.name}`;
  };
  const categoryName = (value) => {
    const name = text(value, 80, '分類名稱');
    if (!name) fail('請填寫分類名稱');
    if (name.includes('/')) fail('分類名稱不可包含「/」');
    return name;
  };
  function createCategory(workspace, payload) {
    const id = uuid(payload.id),
      kind = ['income', 'expense'].includes(payload.kind)
        ? payload.kind
        : fail('分類類型無效'),
      name = categoryName(payload.name),
      icon = text(payload.icon ?? '', 16, '圖示');
    return atomic(() => {
      if (db.prepare('SELECT 1 FROM categories WHERE id=?').get(id))
        return category(workspace, id);
      const parent = payload.parentId
        ? category(workspace, payload.parentId)
        : null;
      if (parent && (parent.parentId || parent.kind !== kind))
        fail('子分類只能建立在同類型的第一層分類下');
      if (
        db
          .prepare(
            'SELECT 1 FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=?'
          )
          .get(workspace, kind, parent?.id ?? null, name)
      )
        fail('分類名稱已存在', 409);
      const sort =
        db
          .prepare(
            'SELECT MAX(sort) AS sort FROM categories WHERE workspace=? AND kind=?'
          )
          .get(workspace, kind).sort ?? 0;
      db.prepare(
        'INSERT INTO categories(id,workspace,kind,name,parentId,icon,sort,archived) VALUES(?,?,?,?,?,?,?,0)'
      ).run(id, workspace, kind, name, parent?.id ?? null, icon, sort + 1);
      return category(workspace, id);
    });
  }
  /** Rewrites the category on transactions/splits that use the old path. */
  function renamePath(workspace, kind, from, to) {
    if (from === to) return;
    const rows = db
      .prepare(
        `SELECT DISTINCT t.id FROM transactions t LEFT JOIN splits s ON s.transactionId=t.id WHERE t.workspace=? AND t.kind=? AND (t.category=? OR t.category LIKE ? OR s.category=? OR s.category LIKE ?)`
      )
      .all(workspace, kind, from, `${from}/%`, from, `${from}/%`);
    const swap = (value) =>
      value === from
        ? to
        : value.startsWith(`${from}/`)
          ? `${to}${value.slice(from.length)}`
          : value;
    for (const { id } of rows) {
      const tx = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
      db.prepare('UPDATE transactions SET category=? WHERE id=?').run(
        swap(tx.category),
        id
      );
      for (const split of db
        .prepare('SELECT * FROM splits WHERE transactionId=?')
        .all(id))
        db.prepare(
          'UPDATE splits SET category=? WHERE transactionId=? AND line=?'
        ).run(swap(split.category), id, split.line);
      rehash(id);
    }
  }
  function updateCategory(workspace, payload) {
    return atomic(() => {
      const row = category(workspace, payload.id);
      const before = categoryPath(row);
      const next = { ...row };
      if (payload.name !== undefined) next.name = categoryName(payload.name);
      if (payload.icon !== undefined)
        next.icon = text(payload.icon, 16, '圖示');
      if (payload.archived !== undefined)
        next.archived = flag(payload.archived, '封存');
      if (payload.sort !== undefined) next.sort = order(payload.sort);
      if (
        next.name !== row.name &&
        db
          .prepare(
            'SELECT 1 FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=? AND id!=?'
          )
          .get(workspace, row.kind, row.parentId, next.name, row.id)
      )
        fail('分類名稱已存在', 409);
      db.prepare(
        'UPDATE categories SET name=?,icon=?,archived=?,sort=? WHERE id=?'
      ).run(next.name, next.icon, next.archived, next.sort, row.id);
      renamePath(workspace, row.kind, before, categoryPath(next));
      return category(workspace, row.id);
    });
  }
  /** Removes a category; its transactions move to `moveTo` (a path) or 未分類. */
  function deleteCategory(workspace, payload) {
    return atomic(() => {
      const row = category(workspace, payload.id);
      if (db.prepare('SELECT 1 FROM categories WHERE parentId=?').get(row.id))
        fail('請先刪除或移動子分類', 409);
      const target =
        payload.moveTo === undefined
          ? '未分類'
          : text(payload.moveTo, 161, '目標分類') || '未分類';
      renamePath(workspace, row.kind, categoryPath(row), target);
      db.prepare('DELETE FROM categories WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }

  const tagList = (value) => {
    const list = (Array.isArray(value) ? value : String(value ?? '').split(','))
      .map((tag) => text(String(tag), 40, '標籤').replace(/,/g, ''))
      .filter(Boolean);
    const tags = [...new Set(list)].join(',');
    if (tags.length > 1000) fail('標籤太多');
    return tags;
  };
  const statusOf = (value) =>
    TRANSACTION_STATUSES.includes(value) ? value : fail('交易狀態無效');
  /**
   * The canonical fields of a transaction (what the de-duplication hash
   * covers), checked against this workspace's accounts.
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
    const splits =
      kind !== 'transfer' &&
      Array.isArray(payload.splits) &&
      payload.splits.length
        ? payload.splits.map((split) => {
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
  /** Categories a transaction uses exist as rows ("父/子" makes both). */
  function ensureCategories(workspace, tx) {
    if (tx.kind === 'transfer') return;
    const paths = tx.splits
      ? tx.splits.map((split) => split.category)
      : [tx.category];
    for (const path of paths) {
      if (!path || path === '未分類') continue;
      const [top, sub] = path.split('/');
      if (!top || path.split('/').length > 2) continue;
      const find = (name, parentId) =>
        db
          .prepare(
            'SELECT * FROM categories WHERE workspace=? AND kind=? AND parentId IS ? AND name=?'
          )
          .get(workspace, tx.kind, parentId, name);
      const add = (name, parentId) => {
        const sort =
          db
            .prepare(
              'SELECT MAX(sort) AS sort FROM categories WHERE workspace=? AND kind=?'
            )
            .get(workspace, tx.kind).sort ?? 0;
        db.prepare(
          "INSERT INTO categories(id,workspace,kind,name,parentId,icon,sort,archived) VALUES(?,?,?,?,?,'',?,0)"
        ).run(randomUUID(), workspace, tx.kind, name, parentId, sort + 1);
        return find(name, parentId);
      };
      const parent = find(top.trim(), null) ?? add(top.trim(), null);
      if (sub?.trim() && !find(sub.trim(), parent.id))
        add(sub.trim(), parent.id);
    }
  }
  /** Postings and split lines for a record, replacing any existing ones. */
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
  /** Recomputes the stored hash from the transaction as it is now. */
  function rehash(id) {
    const tx = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
    const postings = db
      .prepare(
        'SELECT p.*,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=?'
      )
      .all(id);
    const splits = db
      .prepare('SELECT * FROM splits WHERE transactionId=? ORDER BY line')
      .all(id);
    const first =
      tx.kind === 'transfer' ? postings.find((p) => p.amount < 0) : postings[0];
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
  function createTransaction(workspace, payload, pageId = '') {
    return atomic(() => insertTransaction(workspace, payload, pageId));
  }
  /** The body of createTransaction, for use inside another atomic write. */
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
      const amountText = (minor) =>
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
                return toScale
                  ? (current.toAmount / 10 ** toScale).toFixed(toScale)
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
  /** Status for many transactions at once (reconciling, bulk edits). */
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
  /** A transaction with its account, amount, splits and postings. */
  function entry(workspace, id) {
    const tx = transaction(workspace, id);
    const postings = db
      .prepare(
        'SELECT p.*,a.name,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=? ORDER BY amount'
      )
      .all(tx.id);
    const first =
      tx.kind === 'transfer' ? postings.find((p) => p.amount < 0) : postings[0];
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
  // ---- Currencies: base currency and exchange rates ----
  const baseOf = (workspace) =>
    db
      .prepare('SELECT baseCurrency FROM settings WHERE workspace=?')
      .get(workspace)?.baseCurrency ?? 'TWD';
  function setBaseCurrency(workspace, value) {
    const unit = currency(value);
    return atomic(() => {
      db.prepare(
        'INSERT INTO settings(workspace,baseCurrency) VALUES(?,?) ON CONFLICT(workspace) DO UPDATE SET baseCurrency=excluded.baseCurrency'
      ).run(workspace, unit);
      return { baseCurrency: unit };
    });
  }
  const rateText = (value) => {
    const textValue = String(value ?? '').trim();
    if (!/^\d{1,9}(\.\d{1,8})?$/.test(textValue) || !(Number(textValue) > 0))
      fail('匯率請輸入大於零的數字（最多 8 位小數）');
    return textValue;
  };
  /** 1 unit of `currency` = `rate` units of the base currency, on a day. */
  function setRate(workspace, payload) {
    const unit = currency(payload.currency);
    const day = date(payload.date ?? today());
    const rate = rateText(payload.rate);
    return atomic(() => {
      const base = baseOf(workspace);
      if (unit === base) fail('主幣別不需要匯率');
      db.prepare(
        'INSERT INTO rates(workspace,base,currency,date,rate,source) VALUES(?,?,?,?,?,?) ON CONFLICT(workspace,base,currency,date) DO UPDATE SET rate=excluded.rate,source=excluded.source'
      ).run(
        workspace,
        base,
        unit,
        day,
        rate,
        text(payload.source ?? '手動', 200, '來源')
      );
      return { base, currency: unit, date: day, rate };
    });
  }
  function deleteRate(workspace, payload) {
    return atomic(() => {
      db.prepare(
        'DELETE FROM rates WHERE workspace=? AND base=? AND currency=? AND date=?'
      ).run(
        workspace,
        baseOf(workspace),
        currency(payload.currency),
        date(payload.date)
      );
      return { ok: true };
    });
  }
  /** The latest rate on or before `on` for each currency (base = 1). */
  function ratesOn(workspace, on = today()) {
    const base = baseOf(workspace);
    const latest = { [base]: { rate: '1', date: '', source: '' } };
    for (const row of db
      .prepare(
        'SELECT r.* FROM rates r WHERE r.workspace=? AND r.base=? AND r.date<=? AND r.date=(SELECT MAX(date) FROM rates WHERE workspace=r.workspace AND base=r.base AND currency=r.currency AND date<=?)'
      )
      .all(workspace, base, on, on))
      if (row.currency !== base) latest[row.currency] = row;
    return latest;
  }
  /** Minor units of `unit` → minor units of the base currency (rounded). */
  const convert = (minor, unit, base, rates) => {
    if (unit === base) return minor;
    const rate = rates[unit];
    if (!rate) return null;
    const value =
      (minor / 10 ** CURRENCIES[unit]) *
      Number(rate.rate) *
      10 ** CURRENCIES[base];
    return Math.round(value);
  };
  /** Saves today's rates for the given currencies from a public source. */
  async function fetchRates(
    workspace,
    { fetchImpl = fetch, currencies: wanted } = {}
  ) {
    const base = atomic(() => baseOf(workspace), false);
    const list = (wanted ?? []).filter(
      (code) => code !== base && Object.hasOwn(CURRENCIES, code)
    );
    if (!list.length) return { saved: 0 };
    let data;
    try {
      const response = await fetchImpl(`${RATE_SOURCE}${base}`, {
        signal: AbortSignal.timeout(10_000),
      });
      data = await response.json();
      if (!response.ok || data?.result !== 'success' || data.base_code !== base)
        throw new Error('bad response');
    } catch {
      fail('無法取得匯率，請稍後再試或手動輸入', 502);
    }
    const day = today();
    const saved = [];
    atomic(() => {
      for (const code of list) {
        const perBase = Number(data.rates?.[code]);
        if (!(perBase > 0)) continue;
        // The source gives units of `code` per base unit; store the inverse.
        const rate = (1 / perBase)
          .toFixed(8)
          .replace(/0+$/, '')
          .replace(/\.$/, '');
        db.prepare(
          'INSERT INTO rates(workspace,base,currency,date,rate,source) VALUES(?,?,?,?,?,?) ON CONFLICT(workspace,base,currency,date) DO UPDATE SET rate=excluded.rate,source=excluded.source'
        ).run(workspace, base, code, day, rate, 'ExchangeRate-API');
        saved.push(code);
      }
    });
    return { saved: saved.length, currencies: saved };
  }
  function rateList(workspace) {
    return {
      baseCurrency: baseOf(workspace),
      rates: db
        .prepare(
          'SELECT * FROM rates WHERE workspace=? AND base=? ORDER BY currency,date DESC'
        )
        .all(workspace, baseOf(workspace)),
    };
  }

  // ---- Reports ----
  const monthsBetween = (from, to) => {
    const list = [];
    for (let m = from; m <= to && list.length < 240; m = shiftMonth(m, 1))
      list.push(m);
    return list;
  };
  const lastDay = (month) => {
    const [y, m] = month.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  };
  /**
   * Reports for [from, to] (YYYY-MM months) in one currency: monthly cash
   * flow, expense and income by category (with sub-categories), payees,
   * and month-end net worth split into assets and liabilities.
   */
  function reports(workspace, { from, to, currency: unit = 'TWD' }) {
    monthText(from);
    monthText(to);
    if (from > to) fail('開始月份不可晚於結束月份');
    currency(unit);
    const months = monthsBetween(from, to);
    const start = `${from}-01`;
    const end = lastDay(to);
    const flows = new Map(months.map((m) => [m, { income: 0, expense: 0 }]));
    const byCategory = { income: new Map(), expense: new Map() };
    const payees = new Map();
    const rows = db
      .prepare(
        `SELECT t.id,t.kind,t.date,t.payee,t.category,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.deleted=0 AND t.kind IN ('income','expense') AND t.date>=? AND t.date<=? AND a.currency=?`
      )
      .all(workspace, start, end, unit);
    for (const row of rows) {
      const amount = Math.abs(row.amount);
      const flow = flows.get(row.date.slice(0, 7));
      flow[row.kind] = safe(flow[row.kind] + amount);
      const lines = db
        .prepare('SELECT category,amount FROM splits WHERE transactionId=?')
        .all(row.id);
      for (const line of lines.length
        ? lines
        : [{ category: row.category, amount }]) {
        const [top, sub = ''] = line.category.split('/');
        const map = byCategory[row.kind];
        const item = map.get(top) ?? {
          category: top,
          amount: 0,
          children: new Map(),
        };
        item.amount = safe(item.amount + line.amount);
        if (sub)
          item.children.set(
            sub,
            safe((item.children.get(sub) ?? 0) + line.amount)
          );
        map.set(top, item);
      }
      if (row.kind === 'expense') {
        const key = row.payee || '（未填對象）';
        const item = payees.get(key) ?? { payee: key, amount: 0, count: 0 };
        item.amount = safe(item.amount + amount);
        item.count++;
        payees.set(key, item);
      }
    }
    const categoryList = (map) =>
      [...map.values()]
        .map((item) => ({
          category: item.category,
          amount: item.amount,
          children: [...item.children]
            .map(([category, amount]) => ({ category, amount }))
            .sort((a, b) => b.amount - a.amount),
        }))
        .sort((a, b) => b.amount - a.amount);
    // Net worth at each month end, from opening balances and postings.
    const accounts = db
      .prepare('SELECT * FROM accounts WHERE workspace=? AND currency=?')
      .all(workspace, unit);
    const balanceAt = db.prepare(
      'SELECT COALESCE(SUM(p.amount),0) AS total FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=? AND t.deleted=0 AND t.date<=?'
    );
    const netWorth = months.map((month) => {
      let assets = 0;
      let liabilities = 0;
      // Holdings at their price on that month end.
      for (const item of holdingsAt(workspace, lastDay(month)))
        if (item.currency === unit) assets = safe(assets + item.value);
      for (const item of accounts) {
        const balance = safe(
          item.opening + balanceAt.get(item.id, lastDay(month)).total
        );
        if (item.type === 'credit' || item.type === 'loan')
          liabilities = safe(liabilities + balance);
        else assets = safe(assets + balance);
      }
      return { month, assets, liabilities, net: safe(assets + liabilities) };
    });
    return {
      from,
      to,
      currency: unit,
      months: months.map((month) => ({ month, ...flows.get(month) })),
      expense: categoryList(byCategory.expense),
      income: categoryList(byCategory.income),
      payees: [...payees.values()]
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 50),
      netWorth,
    };
  }

  // ---- Investments: trades, prices and holdings (average cost) ----
  const tradeOf = (transactionId) =>
    db.prepare('SELECT * FROM trades WHERE transactionId=?').get(transactionId);
  /** "12.5" → 12500000n (fixed point with `places` decimals). */
  const fixed = (value, places, name) => {
    const textValue = String(value ?? '').trim();
    if (!new RegExp(`^\\d{1,12}(\\.\\d{1,${places}})?$`).test(textValue))
      fail(`${name}格式無效（最多 ${places} 位小數）`);
    const [whole, part = ''] = textValue.split('.');
    return (
      BigInt(whole) * 10n ** BigInt(places) + BigInt(part.padEnd(places, '0'))
    );
  };
  const fixedText = (value, places) => {
    const text = value.toString().padStart(places + 1, '0');
    const whole = text.slice(0, -places);
    const part = text.slice(-places).replace(/0+$/, '');
    return part ? `${whole}.${part}` : whole;
  };
  /** quantity × price in minor units of the account currency (half up). */
  const tradeValue = (quantity, price, unit) => {
    const scale = 10n ** BigInt(CURRENCIES[unit]);
    const raw = quantity * price * scale; // 6 + 8 decimals
    const denominator = 10n ** 14n;
    return Number((raw + denominator / 2n) / denominator);
  };
  const symbolText = (value) => {
    const textValue = String(value ?? '')
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(textValue)) fail('代號格式無效');
    return textValue;
  };
  /** The cash side of a buy or sell, as a `trade` transaction. */
  function insertTrade(
    workspace,
    { id, accountId, date: day, payee, memo, amount }
  ) {
    const value = {
      id,
      kind: 'trade',
      date: day,
      payee,
      category: '',
      memo,
      pageId: '',
      accountId,
      toAccountId: null,
      amount: Math.abs(amount),
      direction: Math.sign(amount),
    };
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO transactions(id,workspace,kind,date,payee,category,memo,pageId,requestHash,createdAt,status,tags,updatedAt) VALUES(?,?,'trade',?,?,'',?,'',?,?,'uncleared','',?)"
    ).run(id, workspace, day, payee, memo, digest(value), now, now);
    db.prepare('INSERT INTO postings VALUES(?,?,?)').run(id, accountId, amount);
  }
  /**
   * Holdings per account and symbol from its trades, in order: average
   * cost, realized gain, dividends; valued at the latest price on or
   * before `on` (prices, the TWSE watchlist, or the last trade).
   */
  function holdingsAt(workspace, on, accountId) {
    const accounts = new Map(
      db
        .prepare('SELECT * FROM accounts WHERE workspace=?')
        .all(workspace)
        .map((row) => [row.id, row])
    );
    const rows = db
      .prepare(
        `SELECT * FROM trades WHERE workspace=? AND date<=?${accountId ? ' AND accountId=?' : ''} ORDER BY date,createdAt`
      )
      .all(...[workspace, on, ...(accountId ? [accountId] : [])]);
    const positions = new Map();
    for (const row of rows) {
      const key = `${row.accountId}\n${row.symbol}`;
      const position = positions.get(key) ?? {
        accountId: row.accountId,
        symbol: row.symbol,
        name: '',
        currency: accounts.get(row.accountId)?.currency ?? 'TWD',
        quantity: 0n,
        cost: 0,
        realized: 0,
        dividends: 0,
        lastPrice: null,
        lastDate: '',
      };
      if (row.name) position.name = row.name;
      const quantity = fixed(row.quantity, 6, '數量');
      if (row.kind === 'buy') {
        position.quantity += quantity;
        position.cost = safe(position.cost + row.amount + row.fee);
      } else if (row.kind === 'sell') {
        const share =
          position.quantity > 0n
            ? Number((BigInt(position.cost) * quantity) / position.quantity)
            : 0;
        position.realized = safe(
          position.realized + row.amount - row.fee - share
        );
        position.cost = safe(position.cost - share);
        position.quantity -= quantity;
      } else if (row.kind === 'split') {
        position.quantity = (position.quantity * quantity) / 1_000_000n;
      } else position.dividends = safe(position.dividends + row.amount);
      if (['buy', 'sell'].includes(row.kind)) {
        position.lastPrice = row.price;
        position.lastDate = row.date;
      }
      positions.set(key, position);
    }
    const priceRow = db.prepare(
      'SELECT * FROM prices WHERE workspace=? AND symbol=? AND date<=? ORDER BY date DESC LIMIT 1'
    );
    const quote = db.prepare(
      'SELECT * FROM watchlist WHERE workspace=? AND symbol=? AND priceMinor IS NOT NULL AND tradeDate<=?'
    );
    return [...positions.values()].map((position) => {
      let price = position.lastPrice;
      let priceDate = position.lastDate;
      let source = '交易';
      const saved = priceRow.get(workspace, position.symbol, on);
      if (saved && saved.date >= priceDate) {
        price = saved.price;
        priceDate = saved.date;
        source = saved.source;
      }
      const twse =
        position.currency === 'TWD'
          ? quote.get(workspace, position.symbol, on)
          : null;
      if (twse && twse.tradeDate >= priceDate) {
        price = fixedText(BigInt(twse.priceMinor), 2);
        priceDate = twse.tradeDate;
        source = 'TWSE';
      }
      const value =
        price === null
          ? 0
          : tradeValue(
              position.quantity,
              fixed(price, 8, '價格'),
              position.currency
            );
      return {
        accountId: position.accountId,
        symbol: position.symbol,
        name: position.name,
        currency: position.currency,
        quantity: fixedText(position.quantity, 6),
        cost: position.cost,
        average:
          position.quantity > 0n
            ? fixedText(
                (BigInt(position.cost) * 10n ** 14n) /
                  position.quantity /
                  10n ** BigInt(CURRENCIES[position.currency]),
                8
              )
            : '0',
        price,
        priceDate,
        priceSource: source,
        value,
        unrealized: safe(value - position.cost),
        realized: position.realized,
        dividends: position.dividends,
      };
    });
  }
  /** Records a buy, sell, dividend or split (with its cash transaction). */
  function createTrade(workspace, payload) {
    return atomic(() => {
      const id = uuid(payload.id);
      if (db.prepare('SELECT 1 FROM trades WHERE id=?').get(id))
        return db.prepare('SELECT * FROM trades WHERE id=?').get(id);
      const target = account(
        workspace,
        text(payload.accountId ?? '', 80, '帳戶')
      );
      const kind = ['buy', 'sell', 'dividend', 'split'].includes(payload.kind)
        ? payload.kind
        : fail('投資類型無效');
      const symbol = symbolText(payload.symbol);
      const day = date(payload.date);
      const name = text(payload.name ?? '', 100, '名稱');
      const memo = text(payload.memo ?? '', 2000, '說明');
      let quantity = '0';
      let price = '0';
      let amount = 0;
      let fee = 0;
      let transactionId = '';
      if (kind === 'buy' || kind === 'sell') {
        const q = fixed(payload.quantity, 6, '數量');
        const p = fixed(payload.price, 8, '價格');
        if (q <= 0n || p <= 0n) fail('數量與價格必須大於零');
        quantity = fixedText(q, 6);
        price = fixedText(p, 8);
        amount = tradeValue(q, p, target.currency);
        fee = payload.fee
          ? moneyMinor(String(payload.fee), target.currency)
          : 0;
        if (kind === 'sell') {
          const held = holdingsAt(workspace, day, target.id).find(
            (item) => item.symbol === symbol
          );
          if (!held || fixed(held.quantity, 6, '數量') < q)
            fail('賣出數量超過持有數量');
        }
        transactionId = randomUUID();
        insertTrade(workspace, {
          id: transactionId,
          accountId: target.id,
          date: day,
          payee: name ? `${symbol} ${name}` : symbol,
          memo: `${kind === 'buy' ? '買入' : '賣出'} ${quantity} @ ${price}${memo ? ` · ${memo}` : ''}`,
          amount: kind === 'buy' ? -(amount + fee) : amount - fee,
        });
      } else if (kind === 'dividend') {
        amount = moneyMinor(String(payload.amount ?? ''), target.currency);
        if (amount <= 0) fail('股利金額必須大於零');
        const tx = insertTransaction(workspace, {
          id: randomUUID(),
          kind: 'income',
          accountId: target.id,
          amount: String(payload.amount),
          date: day,
          payee: name ? `${symbol} ${name}` : symbol,
          category: text(payload.category ?? '', 161, '分類') || '投資/股利',
          memo,
        });
        transactionId = tx.id;
      } else {
        const ratio = fixed(payload.quantity, 6, '拆股比例');
        if (ratio <= 0n) fail('拆股比例必須大於零');
        quantity = fixedText(ratio, 6);
      }
      db.prepare(
        'INSERT INTO trades(id,workspace,accountId,symbol,name,date,kind,quantity,price,amount,fee,transactionId,memo,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        target.id,
        symbol,
        name,
        day,
        kind,
        quantity,
        price,
        amount,
        fee,
        transactionId,
        memo,
        new Date().toISOString()
      );
      return db.prepare('SELECT * FROM trades WHERE id=?').get(id);
    });
  }
  /** Removes a trade with the cash transaction it made. */
  function deleteTrade(workspace, id) {
    return atomic(() => {
      const row =
        db
          .prepare('SELECT * FROM trades WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這筆投資紀錄', 404);
      db.prepare('DELETE FROM trades WHERE id=?').run(row.id);
      if (row.transactionId) {
        db.prepare('DELETE FROM receipts WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM splits WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM postings WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM schedule_posts WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM transactions WHERE id=?').run(
          row.transactionId
        );
      }
      return { id: row.id };
    });
  }
  function setPrice(workspace, payload) {
    const symbol = symbolText(payload.symbol);
    const day = date(payload.date ?? today());
    const price = fixedText(fixed(payload.price, 8, '價格'), 8);
    if (Number(price) <= 0) fail('價格必須大於零');
    return atomic(() => {
      db.prepare(
        'INSERT INTO prices(workspace,symbol,date,price,source) VALUES(?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source'
      ).run(
        workspace,
        symbol,
        day,
        price,
        text(payload.source ?? '手動', 200, '來源')
      );
      return { symbol, date: day, price };
    });
  }
  function investments(workspace, accountId) {
    if (accountId) account(workspace, accountId);
    return {
      holdings: holdingsAt(workspace, '9999-12-31', accountId),
      trades: db
        .prepare(
          `SELECT * FROM trades WHERE workspace=?${accountId ? ' AND accountId=?' : ''} ORDER BY date DESC,createdAt DESC LIMIT 500`
        )
        .all(...[workspace, ...(accountId ? [accountId] : [])]),
    };
  }

  // ---- Categorization rules ----
  const ruleList = (workspace) =>
    db
      .prepare('SELECT * FROM rules WHERE workspace=? ORDER BY createdAt')
      .all(workspace);
  /** The first rule whose keyword is in the payee or memo (case-insensitive). */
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
  /** Categorizes uncategorized income and expenses by the rules. */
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

  // ---- Statement imports ----
  /**
   * Marks rows that already exist in the account (same date, signed amount
   * and payee) so an import never records them twice.
   */
  function previewImport(workspace, { accountId, rows }) {
    const target = account(workspace, text(accountId ?? '', 80, '帳戶'));
    const scale = CURRENCIES[target.currency];
    const existing = db
      .prepare(
        'SELECT t.date,t.payee,p.amount FROM transactions t JOIN postings p ON p.transactionId=t.id WHERE p.accountId=? AND t.deleted=0'
      )
      .all(target.id);
    const keys = new Map();
    for (const row of existing) {
      const key = `${row.date}|${row.amount}|${row.payee.trim()}`;
      keys.set(key, (keys.get(key) ?? 0) + 1);
    }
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
  /** Records the new rows of a preview in one go (all or nothing). */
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
  /** Removes an import's transactions, unless some were reconciled or linked. */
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
  function importList(workspace) {
    return db
      .prepare(
        'SELECT i.*, (SELECT COUNT(*) FROM import_rows r WHERE r.importId=i.id) AS count FROM imports i WHERE workspace=? ORDER BY createdAt DESC LIMIT 50'
      )
      .all(workspace);
  }

  // ---- Reconciliation against a statement ----
  /**
   * For an account up to a statement date: the cleared balance (opening +
   * cleared and reconciled transactions), the transactions still open, and
   * past reconciliations.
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
  /** Locks the cleared transactions once they match the statement balance. */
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

  // ---- Scheduled transactions (bills, salary, subscriptions) ----
  const addDays = (value, days) => {
    const at = new Date(`${value}T00:00:00Z`);
    at.setUTCDate(at.getUTCDate() + days);
    return at.toISOString().slice(0, 10);
  };
  /** The n-th occurrence date; months keep the start day or the month's last day. */
  function occurrenceAt(schedule, n) {
    const step = n * schedule.interval;
    if (schedule.frequency === 'day') return addDays(schedule.startDate, step);
    if (schedule.frequency === 'week')
      return addDays(schedule.startDate, step * 7);
    const [y, m, d] = schedule.startDate.split('-').map(Number);
    const months = schedule.frequency === 'month' ? step : step * 12;
    const first = new Date(Date.UTC(y, m - 1 + months, 1));
    const last = new Date(
      Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)
    ).getUTCDate();
    first.setUTCDate(Math.min(d, last));
    return first.toISOString().slice(0, 10);
  }
  /** Occurrence dates within [from, to] (both inclusive), at most `limit`. */
  function occurrences(schedule, from, to, limit = 400) {
    const dates = [];
    for (let n = 0; n < 100000 && dates.length < limit; n++) {
      const value = occurrenceAt(schedule, n);
      if (value > to || (schedule.endDate && value > schedule.endDate)) break;
      if (value >= from) dates.push(value);
    }
    return dates;
  }
  const schedule = (workspace, id) =>
    db
      .prepare('SELECT * FROM schedules WHERE workspace=? AND id=?')
      .get(workspace, uuid(id)) || fail('找不到這個排程', 404);
  function scheduleFields(workspace, payload, current = {}) {
    const merged = { ...current, ...payload };
    const first = account(workspace, text(merged.accountId ?? '', 80, '帳戶'));
    const kind = ['income', 'expense', 'transfer'].includes(merged.kind)
      ? merged.kind
      : fail('交易類型無效');
    const other =
      kind === 'transfer'
        ? account(workspace, text(merged.toAccountId ?? '', 80, '轉入帳戶'))
        : null;
    if (other && (other.id === first.id || other.currency !== first.currency))
      fail('轉帳必須使用兩個不同的同幣帳戶');
    const amount =
      typeof merged.amount === 'number'
        ? merged.amount
        : moneyMinor(merged.amount, first.currency);
    if (amount <= 0) fail('金額必須大於零');
    const frequency = ['day', 'week', 'month', 'year'].includes(
      merged.frequency
    )
      ? merged.frequency
      : fail('週期無效');
    const interval = Number(merged.interval ?? 1);
    if (!Number.isInteger(interval) || interval < 1 || interval > 999)
      fail('間隔必須是 1–999');
    const startDate = date(merged.startDate);
    const endDate = merged.endDate ? date(merged.endDate) : '';
    if (endDate && endDate < startDate) fail('結束日期不可早於開始日期');
    return {
      kind,
      payee: text(merged.payee ?? '', 200, '對象'),
      category:
        kind === 'transfer'
          ? ''
          : text(merged.category ?? '', 161, '分類') || '未分類',
      memo: text(merged.memo ?? '', 2000, '說明'),
      tags: tagList(merged.tags),
      accountId: first.id,
      toAccountId: other?.id ?? null,
      amount,
      frequency,
      interval,
      startDate,
      endDate,
      autoPost:
        merged.autoPost === undefined ? 0 : Number(Boolean(merged.autoPost)),
      active: merged.active === undefined ? 1 : Number(Boolean(merged.active)),
    };
  }
  function createSchedule(workspace, payload) {
    return atomic(() => {
      const id = uuid(payload.id);
      if (db.prepare('SELECT 1 FROM schedules WHERE id=?').get(id))
        return schedule(workspace, id);
      const row = scheduleFields(workspace, payload);
      db.prepare(
        'INSERT INTO schedules(id,workspace,kind,payee,category,memo,tags,accountId,toAccountId,amount,frequency,interval,startDate,endDate,autoPost,active) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        row.kind,
        row.payee,
        row.category,
        row.memo,
        row.tags,
        row.accountId,
        row.toAccountId,
        row.amount,
        row.frequency,
        row.interval,
        row.startDate,
        row.endDate,
        row.autoPost,
        row.active
      );
      return schedule(workspace, id);
    });
  }
  function updateSchedule(workspace, payload) {
    return atomic(() => {
      const current = schedule(workspace, payload.id);
      const row = scheduleFields(workspace, payload, current);
      db.prepare(
        'UPDATE schedules SET kind=?,payee=?,category=?,memo=?,tags=?,accountId=?,toAccountId=?,amount=?,frequency=?,interval=?,startDate=?,endDate=?,autoPost=?,active=? WHERE id=?'
      ).run(
        row.kind,
        row.payee,
        row.category,
        row.memo,
        row.tags,
        row.accountId,
        row.toAccountId,
        row.amount,
        row.frequency,
        row.interval,
        row.startDate,
        row.endDate,
        row.autoPost,
        row.active,
        current.id
      );
      return schedule(workspace, current.id);
    });
  }
  /** Removes a schedule; transactions it recorded stay. */
  function deleteSchedule(workspace, id) {
    return atomic(() => {
      const row = schedule(workspace, id);
      db.prepare('DELETE FROM schedule_posts WHERE scheduleId=?').run(row.id);
      db.prepare('DELETE FROM schedules WHERE id=?').run(row.id);
      return { id: row.id };
    });
  }
  const today = () => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  };
  const posted = (scheduleId) =>
    new Map(
      db
        .prepare(
          'SELECT date,transactionId FROM schedule_posts WHERE scheduleId=?'
        )
        .all(scheduleId)
        .map((row) => [row.date, row.transactionId])
    );
  /**
   * Occurrences not yet recorded or skipped: overdue ones (up to a year
   * back) and the ones due within `days`.
   */
  function upcoming(workspace, { days = 30, on = today() } = {}) {
    const until = addDays(on, Math.min(Math.max(Number(days) || 30, 1), 366));
    const since = addDays(on, -366);
    const items = [];
    for (const row of db
      .prepare('SELECT * FROM schedules WHERE workspace=? AND active=1')
      .all(workspace)) {
      const done = posted(row.id);
      const unit = account(workspace, row.accountId).currency;
      for (const value of occurrences(row, since, until))
        if (!done.has(value))
          items.push({
            scheduleId: row.id,
            date: value,
            status: value < on ? 'overdue' : value === on ? 'due' : 'upcoming',
            kind: row.kind,
            payee: row.payee,
            category: row.category,
            accountId: row.accountId,
            toAccountId: row.toAccountId,
            amount: row.amount,
            currency: unit,
            autoPost: row.autoPost,
          });
    }
    return items.sort((a, b) => a.date.localeCompare(b.date));
  }
  /** Schedules with their next open occurrence. */
  function schedules(workspace) {
    const on = today();
    return db
      .prepare('SELECT * FROM schedules WHERE workspace=? ORDER BY payee')
      .all(workspace)
      .map((row) => {
        const done = posted(row.id);
        const next = occurrences(
          row,
          addDays(on, -366),
          addDays(on, 3660)
        ).find((value) => !done.has(value));
        return {
          ...row,
          currency: account(workspace, row.accountId).currency,
          next: next ?? null,
          recorded: [...done.values()].filter(Boolean).length,
        };
      });
  }
  const isOccurrence = (row, value) =>
    occurrences(row, value, value, 1).length === 1;
  /** Records one occurrence as a real transaction (once per date). */
  function postOccurrence(workspace, payload, on = today()) {
    const row = schedule(workspace, payload.scheduleId);
    const value = date(payload.date);
    if (!isOccurrence(row, value)) fail('這不是排程的到期日');
    if (
      db
        .prepare('SELECT 1 FROM schedule_posts WHERE scheduleId=? AND date=?')
        .get(row.id, value)
    )
      fail('這一期已經記錄或略過', 409);
    const unit = account(
      workspace,
      payload.accountId ?? row.accountId
    ).currency;
    const tx = insertTransaction(workspace, {
      id: payload.transactionId ?? randomUUID(),
      kind: row.kind,
      accountId: payload.accountId ?? row.accountId,
      toAccountId: row.toAccountId ?? undefined,
      amount:
        payload.amount === undefined
          ? (() => {
              const scale = CURRENCIES[unit];
              return scale
                ? (row.amount / 10 ** scale).toFixed(scale)
                : String(row.amount);
            })()
          : payload.amount,
      date: payload.paidOn ? date(payload.paidOn) : value <= on ? value : on,
      payee: row.payee,
      category: row.category,
      memo: row.memo,
      tags: row.tags,
    });
    db.prepare(
      'INSERT INTO schedule_posts(scheduleId,date,transactionId) VALUES(?,?,?)'
    ).run(row.id, value, tx.id);
    return tx;
  }
  /** Each open occurrence of auto-post schedules up to today is recorded. */
  function runSchedules(workspace, on = today()) {
    return atomic(() => {
      let count = 0;
      for (const item of upcoming(workspace, { days: 1, on }))
        if (item.autoPost && item.date <= on) {
          postOccurrence(
            workspace,
            { scheduleId: item.scheduleId, date: item.date },
            on
          );
          count++;
        }
      return { posted: count };
    }, true);
  }
  /** Marks an occurrence skipped, or paid by an existing transaction. */
  function settleOccurrence(workspace, payload) {
    return atomic(() => {
      const row = schedule(workspace, payload.scheduleId);
      const value = date(payload.date);
      if (!isOccurrence(row, value)) fail('這不是排程的到期日');
      if (
        db
          .prepare('SELECT 1 FROM schedule_posts WHERE scheduleId=? AND date=?')
          .get(row.id, value)
      )
        fail('這一期已經記錄或略過', 409);
      let transactionId = '';
      if (payload.transactionId) {
        transactionId = transaction(workspace, payload.transactionId).id;
        if (
          db
            .prepare('SELECT 1 FROM schedule_posts WHERE transactionId=?')
            .get(transactionId)
        )
          fail('這筆交易已經對應到另一期', 409);
      }
      db.prepare(
        'INSERT INTO schedule_posts(scheduleId,date,transactionId) VALUES(?,?,?)'
      ).run(row.id, value, transactionId);
      return { scheduleId: row.id, date: value, transactionId };
    });
  }
  /** Reopens an occurrence (the transaction it recorded is kept). */
  function reopenOccurrence(workspace, payload) {
    return atomic(() => {
      const row = schedule(workspace, payload.scheduleId);
      db.prepare(
        'DELETE FROM schedule_posts WHERE scheduleId=? AND date=?'
      ).run(row.id, date(payload.date));
      return { ok: true };
    });
  }

  /** Accounts with balances, categories, payees and tags: the app's lists. */
  function overview(workspace) {
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance, (SELECT COUNT(*) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0 AND t.status='uncleared') AS uncleared FROM accounts a WHERE workspace=? ORDER BY archived,sort,name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    // Investment accounts: market value of what they hold, next to cash.
    const held = new Map();
    for (const item of holdingsAt(workspace, today()))
      held.set(
        item.accountId,
        safe((held.get(item.accountId) ?? 0) + item.value)
      );
    for (const row of accounts) row.invested = held.get(row.id) ?? 0;
    const categories = db
      .prepare(
        'SELECT * FROM categories WHERE workspace=? ORDER BY kind,sort,name'
      )
      .all(workspace)
      .map((row) => ({ ...row, path: categoryPath(row) }));
    const payees = db
      .prepare(
        `SELECT payee, COUNT(*) AS uses, MAX(date) AS last FROM transactions WHERE workspace=? AND deleted=0 AND payee!='' AND kind!='trade' GROUP BY payee ORDER BY last DESC LIMIT 500`
      )
      .all(workspace)
      .map((row) => {
        // What this payee was used with last time, for quick entry.
        const last = db
          .prepare(
            'SELECT id FROM transactions WHERE workspace=? AND deleted=0 AND payee=? ORDER BY date DESC,createdAt DESC LIMIT 1'
          )
          .get(workspace, row.payee);
        const item = entry(workspace, last.id);
        return {
          ...row,
          kind: item.kind,
          category: item.category,
          accountId: item.accountId,
        };
      });
    const tags = [
      ...new Set(
        db
          .prepare(
            "SELECT tags FROM transactions WHERE workspace=? AND deleted=0 AND tags!=''"
          )
          .all(workspace)
          .flatMap((row) => row.tags.split(','))
      ),
    ].sort();
    const base = baseOf(workspace);
    const rates = ratesOn(workspace);
    let assets = 0;
    let liabilities = 0;
    const missing = new Set();
    for (const row of accounts) {
      if (row.archived) continue;
      const value = convert(
        safe(row.balance + row.invested),
        row.currency,
        base,
        rates
      );
      if (value === null) {
        missing.add(row.currency);
        continue;
      }
      if (row.type === 'credit' || row.type === 'loan')
        liabilities = safe(liabilities + value);
      else assets = safe(assets + value);
    }
    return {
      accounts,
      categories,
      payees,
      tags,
      baseCurrency: base,
      rates,
      rules: ruleList(workspace),
      total: {
        assets,
        liabilities,
        net: safe(assets + liabilities),
        missing: [...missing],
      },
    };
  }
  function snapshot(workspace, month) {
    financeMonth(month);
    const accounts = db
      .prepare(
        `SELECT a.*, a.opening + COALESCE((SELECT SUM(p.amount) FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=a.id AND t.deleted=0),0) AS balance FROM accounts a WHERE workspace=? ORDER BY name`
      )
      .all(workspace);
    for (const row of accounts) safe(row.balance);
    const rows = db
      .prepare(
        'SELECT * FROM transactions WHERE workspace=? AND date LIKE ? ORDER BY date DESC,createdAt DESC LIMIT 200'
      )
      .all(workspace, `${month}-%`);
    const entries = rows.map((row) => ({
      ...row,
      postings: db
        .prepare(
          'SELECT p.*,a.name,a.currency FROM postings p JOIN accounts a ON a.id=p.accountId WHERE transactionId=? ORDER BY amount'
        )
        .all(row.id),
    }));
    const totals = db
      .prepare(
        `SELECT a.currency,t.kind,t.category,SUM(p.amount) AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.date LIKE ? AND t.deleted=0 AND t.kind IN ('income','expense') GROUP BY a.currency,t.kind,t.category`
      )
      .all(workspace, `${month}-%`);
    for (const row of totals) safe(row.amount);
    for (const unit of Object.keys(CURRENCIES))
      for (const kind of ['income', 'expense'])
        safe(
          totals
            .filter((row) => row.currency === unit && row.kind === kind)
            .reduce((sum, row) => sum + row.amount, 0)
        );
    return {
      month,
      accounts,
      entries,
      totals,
      watchlist: db
        .prepare(
          'SELECT * FROM watchlist WHERE workspace=? AND active=1 ORDER BY symbol'
        )
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  function exportData(workspace) {
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      workspace,
      accounts: db
        .prepare('SELECT * FROM accounts WHERE workspace=? ORDER BY id')
        .all(workspace),
      transactions: db
        .prepare('SELECT * FROM transactions WHERE workspace=? ORDER BY id')
        .all(workspace),
      categories: db
        .prepare('SELECT * FROM categories WHERE workspace=? ORDER BY id')
        .all(workspace),
      splits: db
        .prepare(
          'SELECT s.* FROM splits s JOIN transactions t ON t.id=s.transactionId WHERE t.workspace=? ORDER BY s.transactionId,s.line'
        )
        .all(workspace),
      postings: db
        .prepare(
          'SELECT p.* FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE t.workspace=? ORDER BY p.transactionId,p.accountId'
        )
        .all(workspace),
      watchlist: db
        .prepare('SELECT * FROM watchlist WHERE workspace=? ORDER BY symbol')
        .all(workspace),
      sync:
        db
          .prepare('SELECT * FROM market_sync WHERE workspace=?')
          .get(workspace) ?? null,
    };
  }
  const addSymbol = (workspace, value) =>
    atomic(() => {
      if (typeof value !== 'string' || !/^[0-9][A-Z0-9]{3,5}$/.test(value))
        fail('請輸入四至六位 TWSE 上市代號，例如 2330 或 00400A');
      if (
        !db
          .prepare(
            'SELECT 1 FROM watchlist WHERE workspace=? AND symbol=? AND active=1'
          )
          .get(workspace, value) &&
        db
          .prepare(
            'SELECT count(*) AS count FROM watchlist WHERE workspace=? AND active=1'
          )
          .get(workspace).count >= 100
      )
        fail('第一版觀察清單最多 100 檔');
      db.prepare(
        'INSERT INTO watchlist(workspace,symbol) VALUES(?,?) ON CONFLICT(workspace,symbol) DO UPDATE SET active=1'
      ).run(workspace, value);
    });
  function saveQuotes(workspace, quotes, error = null) {
    atomic(() => {
      const now = new Date().toISOString();
      if (!error)
        for (const quote of quotes)
          db.prepare(
            'UPDATE watchlist SET name=?,priceMinor=?,tradeDate=?,fetchedAt=? WHERE workspace=? AND symbol=?'
          ).run(
            quote.name,
            quote.priceMinor,
            quote.tradeDate,
            now,
            workspace,
            quote.symbol
          );
      // Each close also joins the price history (month-end net worth).
      if (!error)
        for (const quote of quotes)
          db.prepare(
            'INSERT INTO prices(workspace,symbol,date,price,source) VALUES(?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source'
          ).run(
            workspace,
            quote.symbol,
            quote.tradeDate,
            fixedText(BigInt(quote.priceMinor), 2),
            'TWSE'
          );
      db.prepare(
        `INSERT INTO market_sync VALUES(?,?,?,?) ON CONFLICT(workspace) DO UPDATE SET attemptedAt=excluded.attemptedAt,error=excluded.error,succeededAt=COALESCE(excluded.succeededAt,market_sync.succeededAt)`
      ).run(workspace, now, error, error ? null : now);
    });
  }
  /** Workspaces with an active watchlist and when they last synced. */
  const syncCandidates = () =>
    atomic(
      () =>
        db
          .prepare(
            'SELECT w.workspace, s.succeededAt, s.attemptedAt FROM (SELECT DISTINCT workspace FROM watchlist WHERE active=1) w LEFT JOIN market_sync s ON s.workspace=w.workspace'
          )
          .all(),
      false
    );
  return {
    syncCandidates,
    createAccount,
    updateAccount,
    deleteAccount,
    createCategory,
    updateCategory,
    deleteCategory,
    createTransaction,
    updateTransaction,
    setStatus,
    setDeleted,
    entry: (...args) => atomic(() => entry(...args), false),
    query: (...args) => atomic(() => query(...args), false),
    overview: (...args) => atomic(() => overview(...args), false),
    setBudget,
    deleteBudget,
    budgetReport: (...args) => atomic(() => budgetReport(...args), false),
    reports: (...args) => atomic(() => reports(...args), false),
    setBaseCurrency,
    reconcileSummary: (...args) =>
      atomic(() => reconcileSummary(...args), false),
    previewImport: (...args) => atomic(() => previewImport(...args), false),
    createRule,
    deleteRule,
    applyRules,
    addReceipt,
    removeReceipt,
    receiptIn,
    commitImport,
    undoImport,
    importList: (...args) => atomic(() => importList(...args), false),
    finishReconcile,
    createTrade,
    deleteTrade,
    setPrice,
    investments: (...args) => atomic(() => investments(...args), false),
    setRate,
    deleteRate,
    rateList: (...args) => atomic(() => rateList(...args), false),
    fetchRates,
    createSchedule,
    updateSchedule,
    deleteSchedule,
    schedules: (...args) => atomic(() => schedules(...args), false),
    upcoming: (...args) => atomic(() => upcoming(...args), false),
    postOccurrence: (workspace, payload, on) =>
      atomic(() => postOccurrence(workspace, payload, on)),
    settleOccurrence,
    reopenOccurrence,
    runSchedules,
    snapshot: (...args) => atomic(() => snapshot(...args), false),
    exportData: (...args) => atomic(() => exportData(...args), false),
    rebuild() {
      return atomic(() => {
        source.refresh(db, true);
        return {
          source: source.file,
          accounts: db.prepare('SELECT count(*) AS count FROM accounts').get()
            .count,
          transactions: db
            .prepare('SELECT count(*) AS count FROM transactions')
            .get().count,
        };
      }, false);
    },
    sourceFile: source.file,
    addSymbol,
    removeSymbol(workspace, symbol) {
      return atomic(() => {
        if (typeof symbol !== 'string' || !/^[0-9][A-Z0-9]{3,5}$/.test(symbol))
          fail('股票代號無效');
        db.prepare(
          'UPDATE watchlist SET active=0 WHERE workspace=? AND symbol=?'
        ).run(workspace, symbol);
      });
    },
    saveQuotes,
    close: () => db.close(),
    async backup() {
      atomic(() => undefined, false);
      return backupCurrent();
    },
  };
}
