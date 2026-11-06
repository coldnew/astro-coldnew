import { createHash, randomUUID } from 'node:crypto';
import { mkdir, realpath } from 'node:fs/promises';
import path from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';
import { ContentError } from './content-store.mjs';
import { createFinanceSource } from './finance-source.mjs';

export const FINANCE_SCHEMA_VERSION = 3;
export const CURRENCIES = { TWD: 2, USD: 2, JPY: 0 };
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
    });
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
  function createAccount(workspace, payload) {
    const id = uuid(payload.id),
      name = text(payload.name, 80, '帳戶名稱'),
      unit = currency(payload.currency);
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
      db.prepare('INSERT INTO accounts VALUES(?,?,?,?,?)').run(
        id,
        workspace,
        name,
        unit,
        opening
      );
      return account(workspace, id);
    });
  }
  function createTransaction(workspace, payload, pageId) {
    return atomic(() => {
      const id = uuid(payload.id),
        first = account(workspace, text(payload.accountId, 80, '帳戶'));
      const amount = moneyMinor(payload.amount, first.currency);
      if (amount <= 0) fail('金額必須大於零');
      const kind = payload.kind;
      if (!['income', 'expense', 'transfer'].includes(kind))
        fail('交易類型無效');
      const other =
        kind === 'transfer'
          ? account(workspace, text(payload.toAccountId, 80, '轉入帳戶'))
          : null;
      if (other && (other.id === first.id || other.currency !== first.currency))
        fail('轉帳必須使用兩個不同的同幣帳戶');
      const record = {
        id,
        kind,
        date: date(payload.date),
        payee: text(payload.payee ?? '', 200, '對象'),
        category:
          kind === 'transfer'
            ? ''
            : text(payload.category ?? '', 80, '分類') || '未分類',
        memo: text(payload.memo ?? '', 2000, '說明'),
        pageId,
        accountId: first.id,
        toAccountId: other?.id ?? null,
        amount,
      };
      const hash = digest(record);
      const old = db.prepare('SELECT * FROM transactions WHERE id=?').get(id);
      if (old) {
        if (old.workspace === workspace && old.requestHash === hash) return old;
        fail('紀錄 ID 已使用，請勿重複入帳', 409);
      }
      db.prepare(
        'INSERT INTO transactions(id,workspace,kind,date,payee,category,memo,pageId,requestHash,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        kind,
        record.date,
        record.payee,
        record.category,
        record.memo,
        pageId,
        hash,
        new Date().toISOString()
      );
      const post = db.prepare('INSERT INTO postings VALUES(?,?,?)');
      post.run(id, first.id, kind === 'income' ? amount : -amount);
      if (other) post.run(id, other.id, amount);
      return transaction(workspace, id);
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
      db.prepare(
        'UPDATE transactions SET deleted=?,revision=revision+1 WHERE id=?'
      ).run(Number(payload.deleted), row.id);
      return transaction(workspace, row.id);
    });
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
        `SELECT a.currency,t.kind,t.category,SUM(p.amount) AS amount FROM transactions t JOIN postings p ON p.transactionId=t.id JOIN accounts a ON a.id=p.accountId WHERE t.workspace=? AND t.date LIKE ? AND t.deleted=0 AND t.kind!='transfer' GROUP BY a.currency,t.kind,t.category`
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
      version: 1,
      exportedAt: new Date().toISOString(),
      workspace,
      accounts: db
        .prepare('SELECT * FROM accounts WHERE workspace=? ORDER BY id')
        .all(workspace),
      transactions: db
        .prepare('SELECT * FROM transactions WHERE workspace=? ORDER BY id')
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
      db.prepare(
        `INSERT INTO market_sync VALUES(?,?,?,?) ON CONFLICT(workspace) DO UPDATE SET attemptedAt=excluded.attemptedAt,error=excluded.error,succeededAt=COALESCE(excluded.succeededAt,market_sync.succeededAt)`
      ).run(workspace, now, error, error ? null : now);
    });
  }
  return {
    createAccount,
    createTransaction,
    setDeleted,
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
