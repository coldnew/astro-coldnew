import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ContentError } from './content-store.mjs';

const fail = (message) => {
  throw new ContentError(`財務來源：${message}`, 409);
};
export const FINANCE_SOURCE_FORMAT = 'notes-finance';
const tables = {
  accounts: [
    'accounts',
    ['id', 'workspace', 'name', 'currency', 'opening'],
    'id',
  ],
  transactions: [
    'transactions',
    [
      'id',
      'workspace',
      'kind',
      'date',
      'payee',
      'category',
      'memo',
      'pageId',
      'revision',
      'deleted',
      'requestHash',
      'createdAt',
    ],
    'id',
  ],
  postings: [
    'postings',
    ['transactionId', 'accountId', 'amount'],
    'transactionId,accountId',
  ],
  watchlist: [
    'watchlist',
    [
      'workspace',
      'symbol',
      'name',
      'priceMinor',
      'tradeDate',
      'fetchedAt',
      'active',
    ],
    'workspace,symbol',
  ],
  marketSync: [
    'market_sync',
    ['workspace', 'attemptedAt', 'error', 'succeededAt'],
    'workspace',
  ],
};
export const sourceDigest = (text) =>
  createHash('sha256').update(text).digest('hex');
const isText = (value, max, empty = true) =>
  typeof value === 'string' &&
  value.length <= max &&
  (empty || value.trim().length > 0);
const integer = (value, max = Number.MAX_SAFE_INTEGER) =>
  Number.isSafeInteger(value) && Math.abs(value) <= max;
const workspace = (value) =>
  typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
const uuid = (value) =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
const day = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const instant = (value) =>
  typeof value === 'string' &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString() === value;
const exactKeys = (object, keys) =>
  object &&
  typeof object === 'object' &&
  !Array.isArray(object) &&
  Object.keys(object).length === keys.length &&
  keys.every((key) => Object.hasOwn(object, key));

export function validateFinanceSource(data) {
  if (
    !exactKeys(data, ['format', 'version', ...Object.keys(tables)]) ||
    data.format !== FINANCE_SOURCE_FORMAT ||
    data.version !== 1
  )
    fail('格式／版本不支援，請勿覆蓋檔案');
  for (const [key, [, columns]] of Object.entries(tables)) {
    if (
      !Array.isArray(data[key]) ||
      data[key].some((row) => !exactKeys(row, columns))
    )
      fail(`${key} 欄位不完整或有未知欄位`);
  }
  const accounts = new Map(),
    transactions = new Map(),
    names = new Set(),
    seen = new Set();
  for (const row of data.accounts) {
    const key = JSON.stringify([row.workspace, row.name]);
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !isText(row.name, 80, false) ||
      !['TWD', 'USD', 'JPY'].includes(row.currency) ||
      !integer(row.opening, 1e12) ||
      accounts.has(row.id) ||
      names.has(key)
    )
      fail('帳戶資料無效／重複');
    accounts.set(row.id, row);
    names.add(key);
  }
  for (const row of data.transactions) {
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !['income', 'expense', 'transfer'].includes(row.kind) ||
      !day(row.date) ||
      !isText(row.payee, 200) ||
      !isText(row.category, 80, row.kind === 'transfer') ||
      !isText(row.memo, 2000) ||
      !isText(row.pageId, 2048, false) ||
      !integer(row.revision) ||
      row.revision < 1 ||
      ![0, 1].includes(row.deleted) ||
      !instant(row.createdAt) ||
      typeof row.requestHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(row.requestHash) ||
      transactions.has(row.id)
    )
      fail('交易資料無效／重複');
    transactions.set(row.id, { ...row, postings: [] });
  }
  for (const row of data.postings) {
    const tx = transactions.get(row.transactionId),
      account = accounts.get(row.accountId),
      key = JSON.stringify([row.transactionId, row.accountId]);
    if (
      !tx ||
      !account ||
      tx.workspace !== account.workspace ||
      !integer(row.amount, 1e12) ||
      !row.amount ||
      seen.has(key)
    )
      fail('分錄無效、跨工作區或缺少關聯帳戶／交易');
    tx.postings.push(row);
    seen.add(key);
  }
  for (const tx of transactions.values()) {
    const postings = tx.postings;
    if (tx.kind === 'transfer') {
      if (
        postings.length !== 2 ||
        postings[0].amount + postings[1].amount !== 0 ||
        accounts.get(postings[0].accountId).currency !==
          accounts.get(postings[1].accountId).currency ||
        tx.category !== ''
      )
        fail('轉帳分錄不平衡或幣別不同');
    } else if (
      postings.length !== 1 ||
      (tx.kind === 'income' ? postings[0].amount <= 0 : postings[0].amount >= 0)
    )
      fail('收支分錄數目／方向無效');
    const first =
      tx.kind === 'transfer' ? postings.find((p) => p.amount < 0) : postings[0];
    const other =
      tx.kind === 'transfer' ? postings.find((p) => p.amount > 0) : null;
    const record = {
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
    };
    if (sourceDigest(JSON.stringify(record)) !== tx.requestHash)
      fail('交易內容與去重雜湊不一致，請還原完整紀錄');
  }
  seen.clear();
  for (const row of data.watchlist) {
    const key = JSON.stringify([row.workspace, row.symbol]);
    if (
      !workspace(row.workspace) ||
      typeof row.symbol !== 'string' ||
      !/^[0-9][A-Z0-9]{3,5}$/.test(row.symbol) ||
      !isText(row.name, 100) ||
      ![0, 1].includes(row.active) ||
      seen.has(key)
    )
      fail('觀察清單資料無效／重複');
    if (
      row.priceMinor === null
        ? row.tradeDate !== null || row.fetchedAt !== null
        : !integer(row.priceMinor, 1e12) ||
          row.priceMinor <= 0 ||
          !day(row.tradeDate) ||
          !instant(row.fetchedAt)
    )
      fail('行情價格／日期無效');
    seen.add(key);
  }
  seen.clear();
  for (const row of data.marketSync) {
    if (
      !workspace(row.workspace) ||
      !instant(row.attemptedAt) ||
      (row.error !== null && !isText(row.error, 5000)) ||
      (row.succeededAt !== null && !instant(row.succeededAt)) ||
      seen.has(row.workspace)
    )
      fail('同步狀態無效／重複');
    seen.add(row.workspace);
  }
  return data;
}
export function dumpFinanceSource(db) {
  const value = { format: FINANCE_SOURCE_FORMAT, version: 1 };
  for (const [key, [table, columns, order]] of Object.entries(tables))
    value[key] = db
      .prepare(`SELECT ${columns.join(',')} FROM ${table} ORDER BY ${order}`)
      .all();
  return validateFinanceSource(value);
}
export function importFinanceSource(db, value) {
  validateFinanceSource(value);
  for (const table of [
    'postings',
    'transactions',
    'accounts',
    'watchlist',
    'market_sync',
  ])
    db.exec(`DELETE FROM ${table}`);
  for (const [key, [table, columns]] of Object.entries(tables)) {
    const statement = db.prepare(
      `INSERT INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`
    );
    for (const row of value[key])
      statement.run(...columns.map((column) => row[column]));
  }
}
function regular(file, directory = false) {
  try {
    const info = fs.lstatSync(file);
    if (
      info.isSymbolicLink() ||
      (directory ? !info.isDirectory() : !info.isFile())
    )
      fail('來源路徑不可為連結或特殊檔案');
    return true;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}
function atomicFile(file, contents) {
  regular(file);
  const temporary = `${file}.${randomUUID()}.tmp`;
  let descriptor;
  try {
    descriptor = fs.openSync(temporary, 'wx', 0o600);
    fs.writeFileSync(descriptor, contents, 'utf8');
    fs.fsyncSync(descriptor);
    fs.closeSync(descriptor);
    descriptor = undefined;
    fs.renameSync(temporary, file);
    const folder = fs.openSync(path.dirname(file), 'r');
    try {
      fs.fsyncSync(folder);
    } finally {
      fs.closeSync(folder);
    }
  } finally {
    if (descriptor !== undefined) fs.closeSync(descriptor);
    try {
      fs.unlinkSync(temporary);
    } catch {
      // A failed cleanup leaves an ignored temporary file; preserve the primary error.
    }
  }
}
const encode = (value) => `${JSON.stringify(value, null, 2)}\n`;
export function createFinanceSource(root) {
  const directory = path.join(root, 'finance');
  if (!regular(directory, true)) {
    fs.mkdirSync(directory, { mode: 0o700, recursive: true });
    regular(directory, true);
  }
  const file = path.join(directory, 'ledger.json'),
    marker = path.join(directory, 'manifest.json');
  function manifest() {
    if (!regular(marker)) return false;
    let value;
    try {
      value = JSON.parse(fs.readFileSync(marker, 'utf8'));
    } catch {
      fail('manifest.json 損壞或有合併衝突');
    }
    if (
      !exactKeys(value, ['format', 'version', 'source']) ||
      value.format !== FINANCE_SOURCE_FORMAT ||
      value.version !== 1 ||
      value.source !== 'ledger.json'
    )
      fail('manifest.json 版本／格式無效');
    return true;
  }
  function read() {
    manifest();
    if (!regular(file))
      fail('ledger.json 遺失，請從 Git 還原；不會以空帳目覆蓋');
    const raw = fs.readFileSync(file, 'utf8');
    let value;
    try {
      value = JSON.parse(raw);
    } catch {
      fail('ledger.json 損壞或有合併衝突，請先修復／從 Git 還原');
    }
    return { value: validateFinanceSource(value), digest: sourceDigest(raw) };
  }
  const remember = (db, digest) =>
    db
      .prepare(
        'INSERT INTO finance_source_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest'
      )
      .run(digest);
  let dataVersion;
  function refresh(db, force = false) {
    const source = read();
    const currentVersion = db.prepare('PRAGMA data_version').get().data_version;
    const current = db
      .prepare('SELECT digest FROM finance_source_state WHERE id=1')
      .get();
    if (
      force ||
      current?.digest !== source.digest ||
      (dataVersion !== undefined && dataVersion !== currentVersion)
    ) {
      importFinanceSource(db, source.value);
      remember(db, source.digest);
    }
    dataVersion = currentVersion;
    return source;
  }
  function persist(db) {
    const raw = encode(dumpFinanceSource(db));
    // Durable source precedes cache COMMIT. A crash can only leave a stale cache.
    const current = read();
    const indexed = db
      .prepare('SELECT digest FROM finance_source_state WHERE id=1')
      .get();
    if (current.digest !== indexed?.digest)
      fail('來源檔在寫入期間改變，請重新載入後重試');
    if (current.digest !== sourceDigest(raw)) atomicFile(file, raw);
    remember(db, sourceDigest(raw));
  }
  function initialize(db, { legacy = false } = {}) {
    const registered = Boolean(
      db.prepare('SELECT 1 FROM finance_source_state WHERE id=1').get()
    );
    const marked = manifest();
    const exists = regular(file);
    if (!exists && (registered || marked))
      fail('ledger.json 遺失，請從 Git 還原；不會從舊索引反向覆蓋');
    if (!exists) atomicFile(file, encode(dumpFinanceSource(db)));
    else if (!registered && legacy) {
      const cached = dumpFinanceSource(db);
      if (
        Object.keys(tables).some((key) => cached[key].length) &&
        encode(cached) !== encode(read().value)
      )
        fail('既有資料庫與來源檔不同，請保留備份後先確認遷移來源');
    }
    refresh(db, true);
    if (!marked)
      atomicFile(
        marker,
        encode({
          format: FINANCE_SOURCE_FORMAT,
          version: 1,
          source: 'ledger.json',
        })
      );
  }
  return { file, read, refresh, persist, initialize };
}
