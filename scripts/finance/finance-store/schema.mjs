// @ts-check
import { randomUUID } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { createFinanceSource } from '../finance-source.mjs';
import { fail } from './values.mjs';

/** @import { FinanceAtomic, FinanceRow } from '../finance-types' */

export const FINANCE_SCHEMA_VERSION = 17;

/**
 * Opens data/finance.sqlite under the root, migrates it to the current
 * schema and indexes the ledger source; `atomic` runs one transaction.
 *
 * @param {string} root
 */
export async function openFinanceDatabase(root) {
  root = await realpath(root);
  const directory = path.join(root, 'data');
  await mkdir(directory, { recursive: true });
  if ((await realpath(directory)) !== directory) fail('財務資料目錄不可為連結');
  const file = path.join(directory, 'finance.sqlite');
  try {
    if ((await realpath(file)) !== file) fail('財務資料庫不可為連結');
  } catch (error) {
    if (/** @type {NodeJS.ErrnoException} */ (error).code !== 'ENOENT')
      throw error;
  }
  const db = new DatabaseSync(file, { timeout: 5000 });
  /** @type {ReturnType<typeof createFinanceSource> | undefined} */
  let source;
  /** @type {FinanceAtomic} */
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
    // PRAGMA user_version always returns one row with an integer.
    const version = /** @type {FinanceRow} */ (
      db.prepare('PRAGMA user_version').get()
    ).user_version;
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
          // count(*) always returns one row.
          /** @type {FinanceRow} */ (
            db.prepare(`SELECT count(*) AS count FROM ${table}`).get()
          ).count,
        0
      );
      if (count) await backupCurrent();
    }
    let rebuildAccounts = false;
    let rebuildTransactions = false;
    atomic(() => {
      const indexedVersion = /** @type {FinanceRow} */ (
        db.prepare('PRAGMA user_version').get()
      ).user_version;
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
        /** @param {string} table */
        const columns = (table) =>
          new Set(
            db
              .prepare(`PRAGMA table_info(${table})`)
              .all()
              .map((row) => row.name)
          );
        /**
         * @param {string} table
         * @param {string} column
         * @param {string} definition
         */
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
    // v13: credit limits. Added after the v7 rebuild, which recreates the
    // accounts table with its original columns.
    atomic(() => {
      const has = db
        .prepare('PRAGMA table_info(accounts)')
        .all()
        .some(
          (column) => /** @type {FinanceRow} */ (column).name === 'creditLimit'
        );
      if (!has)
        db.exec(
          'ALTER TABLE accounts ADD COLUMN creditLimit INTEGER NOT NULL DEFAULT 0'
        );
      if (
        /** @type {FinanceRow} */ (db.prepare('PRAGMA user_version').get())
          .user_version < 13
      )
        db.exec('PRAGMA user_version=13');
      // v14: savings goals.
      db.exec(`
        CREATE TABLE IF NOT EXISTS goals (id TEXT PRIMARY KEY, workspace TEXT NOT NULL, name TEXT NOT NULL, currency TEXT NOT NULL, target INTEGER NOT NULL CHECK(target > 0), targetDate TEXT NOT NULL DEFAULT '', accountId TEXT, saved INTEGER NOT NULL DEFAULT 0 CHECK(saved >= 0), archived INTEGER NOT NULL DEFAULT 0, createdAt TEXT NOT NULL);
        CREATE INDEX IF NOT EXISTS goals_workspace ON goals(workspace);
      `);
      if (
        /** @type {FinanceRow} */ (db.prepare('PRAGMA user_version').get())
          .user_version < 14
      )
        db.exec('PRAGMA user_version=14');
      // v15: named account groups (「美股帳戶」); '' is 未分組.
      if (
        !db
          .prepare('PRAGMA table_info(accounts)')
          .all()
          .some(
            (column) => /** @type {FinanceRow} */ (column).name === 'groupName'
          )
      )
        db.exec(
          "ALTER TABLE accounts ADD COLUMN groupName TEXT NOT NULL DEFAULT ''"
        );
      if (
        /** @type {FinanceRow} */ (db.prepare('PRAGMA user_version').get())
          .user_version < 15
      )
        db.exec('PRAGMA user_version=15');
      // v16: the day's open, high, low and volume with each close.
      if (
        !db
          .prepare('PRAGMA table_info(prices)')
          .all()
          .some(
            (column) => /** @type {FinanceRow} */ (column).name === 'volume'
          )
      )
        db.exec(`
          ALTER TABLE prices ADD COLUMN open TEXT NOT NULL DEFAULT '';
          ALTER TABLE prices ADD COLUMN high TEXT NOT NULL DEFAULT '';
          ALTER TABLE prices ADD COLUMN low TEXT NOT NULL DEFAULT '';
          ALTER TABLE prices ADD COLUMN volume TEXT NOT NULL DEFAULT '';
        `);
      if (
        /** @type {FinanceRow} */ (db.prepare('PRAGMA user_version').get())
          .user_version < 16
      )
        db.exec('PRAGMA user_version=16');
      // v17: an account's logo source (a site like esunbank.com.tw or an image URL).
      if (
        !db
          .prepare('PRAGMA table_info(accounts)')
          .all()
          .some((column) => /** @type {FinanceRow} */ (column).name === 'logo')
      )
        db.exec(
          "ALTER TABLE accounts ADD COLUMN logo TEXT NOT NULL DEFAULT ''"
        );
      if (
        /** @type {FinanceRow} */ (db.prepare('PRAGMA user_version').get())
          .user_version < 17
      )
        db.exec('PRAGMA user_version=17');
    });
    const files = createFinanceSource(root);
    atomic(() => files.initialize(db, { legacy: version > 0 && version < 3 }));
    source = files;
  } catch (error) {
    db.close();
    throw error;
  }
  return { db, atomic, source, backupCurrent };
}
