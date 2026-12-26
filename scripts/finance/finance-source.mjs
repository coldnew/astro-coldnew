// @ts-check
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ContentError } from '../content/content-store.mjs';
import { CURRENCIES } from './finance-currencies.mjs';
import {
  canonicalFinanceSource,
  joinFinanceSource,
  splitFinanceSource,
} from './finance-split.mjs';

/** @import { FinanceDb, FinanceRow } from './finance-types' */

/**
 * A ledger (`finance/ledger.json`) after `validateFinanceSource`: `format`,
 * `version` and one array of rows per table in `tables`.
 * @typedef {Record<string, any>} FinanceSource
 */

/** @type {(message: string) => never} */
const fail = (message) => {
  throw new ContentError(`財務來源：${message}`, 409);
};
export const FINANCE_SOURCE_FORMAT = 'notes-finance';
/**
 * v2: account types, categories, transaction status/tags and splits.
 * v3: budgets.
 * v4: scheduled transactions (bills) and their recorded occurrences.
 * v5: more currencies, base currency, exchange rates, cross-currency transfers.
 * v6: investments (trades, prices) and the `trade` transaction kind.
 * v7: account reconciliations against statements.
 * v8: statement imports (each batch and the transactions it created).
 * v9: receipts attached to transactions (content-addressed files).
 * v10: categorization rules (keyword → category).
 * v11: credit card limits on accounts.
 * v12: savings goals.
 * v13: named account groups.
 * v14: open, high, low and volume with a close ('' when unknown).
 */
export const FINANCE_SOURCE_VERSION = 15;
export const RECEIPT_FILE = /^[a-f0-9]{64}\.(jpg|png|webp|gif|pdf)$/;
export const TRADE_KINDS = ['buy', 'sell', 'dividend', 'split'];
export const SCHEDULE_FREQUENCIES = ['day', 'week', 'month', 'year'];
export const ACCOUNT_TYPES = [
  'cash',
  'bank',
  'credit',
  'savings',
  'investment',
  'loan',
  'asset',
];
export const TRANSACTION_STATUSES = ['uncleared', 'cleared', 'reconciled'];
/**
 * Each ledger key → its SQLite table, columns and ordering (`ORDER BY`).
 * @type {Record<string, [table: string, columns: string[], order: string]>}
 */
export const FINANCE_TABLES = {
  accounts: [
    'accounts',
    [
      'id',
      'workspace',
      'name',
      'currency',
      'opening',
      'type',
      'archived',
      'sort',
      'creditLimit',
      'groupName',
      'logo',
    ],
    'id',
  ],
  categories: [
    'categories',
    ['id', 'workspace', 'kind', 'name', 'parentId', 'icon', 'sort', 'archived'],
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
      'status',
      'tags',
      'updatedAt',
    ],
    'id',
  ],
  splits: [
    'splits',
    ['transactionId', 'line', 'category', 'amount', 'memo'],
    'transactionId,line',
  ],
  budgets: [
    'budgets',
    [
      'id',
      'workspace',
      'category',
      'currency',
      'month',
      'amount',
      'rollover',
      'since',
    ],
    'id',
  ],
  schedules: [
    'schedules',
    [
      'id',
      'workspace',
      'kind',
      'payee',
      'category',
      'memo',
      'tags',
      'accountId',
      'toAccountId',
      'amount',
      'frequency',
      'interval',
      'startDate',
      'endDate',
      'autoPost',
      'active',
    ],
    'id',
  ],
  schedulePosts: [
    'schedule_posts',
    ['scheduleId', 'date', 'transactionId'],
    'scheduleId,date',
  ],
  settings: ['settings', ['workspace', 'baseCurrency'], 'workspace'],
  trades: [
    'trades',
    [
      'id',
      'workspace',
      'accountId',
      'symbol',
      'name',
      'date',
      'kind',
      'quantity',
      'price',
      'amount',
      'fee',
      'transactionId',
      'memo',
      'createdAt',
    ],
    'id',
  ],
  prices: [
    'prices',
    [
      'workspace',
      'symbol',
      'date',
      'price',
      'source',
      'open',
      'high',
      'low',
      'volume',
    ],
    'workspace,symbol,date',
  ],
  reconciliations: [
    'reconciliations',
    ['id', 'workspace', 'accountId', 'date', 'balance', 'createdAt'],
    'id',
  ],
  imports: [
    'imports',
    ['id', 'workspace', 'accountId', 'fileName', 'createdAt'],
    'id',
  ],
  importRows: [
    'import_rows',
    ['importId', 'transactionId'],
    'importId,transactionId',
  ],
  receipts: [
    'receipts',
    ['transactionId', 'file', 'name', 'size', 'createdAt'],
    'transactionId,file',
  ],
  rules: [
    'rules',
    ['id', 'workspace', 'keyword', 'kind', 'category', 'createdAt'],
    'id',
  ],
  goals: [
    'goals',
    [
      'id',
      'workspace',
      'name',
      'currency',
      'target',
      'targetDate',
      'accountId',
      'saved',
      'archived',
      'createdAt',
    ],
    'id',
  ],
  rates: [
    'rates',
    ['workspace', 'base', 'currency', 'date', 'rate', 'source'],
    'workspace,base,currency,date',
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
const tables = FINANCE_TABLES;
/** @param {string} text */
export const sourceDigest = (text) =>
  createHash('sha256').update(text).digest('hex');
/**
 * @param {unknown} value
 * @param {number} max
 */
const isText = (value, max, empty = true) =>
  typeof value === 'string' &&
  value.length <= max &&
  (empty || value.trim().length > 0);
/**
 * @param {unknown} value
 * @param {number} [max]
 */
const integer = (value, max = Number.MAX_SAFE_INTEGER) =>
  // `isSafeInteger` returned true, so `value` is a number.
  Number.isSafeInteger(value) && Math.abs(/** @type {number} */ (value)) <= max;
/** @param {unknown} value */
const workspace = (value) =>
  typeof value === 'string' && /^[a-z0-9-]{1,80}$/.test(value);
/** @param {unknown} value */
const uuid = (value) =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value);
/** @param {unknown} value */
const day = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
  new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
/** @param {unknown} value */
const instant = (value) =>
  typeof value === 'string' &&
  !Number.isNaN(Date.parse(value)) &&
  new Date(value).toISOString() === value;
/**
 * @param {any} object
 * @param {string[]} keys
 */
const exactKeys = (object, keys) =>
  object &&
  typeof object === 'object' &&
  !Array.isArray(object) &&
  Object.keys(object).length === keys.length &&
  keys.every((key) => Object.hasOwn(object, key));

/**
 * A v1 ledger read as v2: accounts are bank accounts, transactions are
 * uncleared without tags, and the categories already used become rows.
 * @param {any} input parsed JSON; `validateFinanceSource` checks the result
 * @returns {any}
 */
export function upgradeFinanceSource(input) {
  let data = upgradeFromV1(input);
  // v2 → v3: no budgets yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 2)
    data = { ...data, version: 3, budgets: [] };
  // v3 → v4: no schedules yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 3)
    data = { ...data, version: 4, schedules: [], schedulePosts: [] };
  // v4 → v5: no settings or rates yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 4)
    data = { ...data, version: 5, settings: [], rates: [] };
  // v5 → v6: no investments yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 5)
    data = { ...data, version: 6, trades: [], prices: [] };
  // v6 → v7: no reconciliations yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 6)
    data = { ...data, version: 7, reconciliations: [] };
  // v7 → v8: no imports yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 7)
    data = { ...data, version: 8, imports: [], importRows: [] };
  // v8 → v9: no receipts yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 8)
    data = { ...data, version: 9, receipts: [] };
  // v9 → v10: no rules yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 9)
    data = { ...data, version: 10, rules: [] };
  // v10 → v11: no credit limits yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 10)
    data = {
      ...data,
      version: 11,
      accounts: (data.accounts ?? []).map((/** @type {any} */ row) => ({
        ...row,
        creditLimit: 0,
      })),
    };
  // v11 → v12: no savings goals yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 11)
    data = { ...data, version: 12, goals: [] };
  // v12 → v13: accounts not in a named group yet.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 12)
    data = {
      ...data,
      version: 13,
      accounts: (data.accounts ?? []).map((/** @type {any} */ row) => ({
        ...row,
        groupName: '',
      })),
    };
  // v13 → v14: closes without the day's open, high, low and volume.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 13)
    data = {
      ...data,
      version: 14,
      prices: (data.prices ?? []).map((/** @type {any} */ row) => ({
        ...row,
        open: '',
        high: '',
        low: '',
        volume: '',
      })),
    };
  // v14 → v15: accounts without a logo.
  if (data?.format === FINANCE_SOURCE_FORMAT && data.version === 14)
    data = {
      ...data,
      version: 15,
      accounts: (data.accounts ?? []).map((/** @type {any} */ row) => ({
        ...row,
        logo: '',
      })),
    };
  return data;
}
/**
 * @param {any} data
 * @returns {any}
 */
function upgradeFromV1(data) {
  if (
    !data ||
    typeof data !== 'object' ||
    data.format !== FINANCE_SOURCE_FORMAT ||
    data.version !== 1
  )
    return data;
  /** @type {Map<string, unknown[]>} */
  const used = new Map();
  for (const row of Array.isArray(data.transactions) ? data.transactions : [])
    if (row?.kind !== 'transfer' && typeof row?.category === 'string') {
      const key = JSON.stringify([row.workspace, row.kind, row.category]);
      if (row.category && !used.has(key))
        used.set(key, [row.workspace, row.kind, row.category]);
    }
  /** @param {string} parts */
  const id = (parts) => {
    // Stable ids, so upgrading the same file twice gives the same result.
    const hex = createHash('sha256').update(parts).digest('hex');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-4${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
  };
  const { marketSync, watchlist, postings, accounts, transactions } = data;
  return {
    format: FINANCE_SOURCE_FORMAT,
    version: 2,
    accounts: (accounts ?? []).map((/** @type {any} */ row) => ({
      ...row,
      type: 'bank',
      archived: 0,
      sort: 0,
    })),
    categories: [...used.values()]
      .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)))
      .map(([workspace, kind, name]) => ({
        id: id(JSON.stringify(['category', workspace, kind, name])),
        workspace,
        kind,
        name,
        parentId: null,
        icon: '',
        sort: 0,
        archived: 0,
      })),
    transactions: (transactions ?? []).map((/** @type {any} */ row) => ({
      ...row,
      status: 'uncleared',
      tags: '',
      updatedAt: row?.createdAt,
    })),
    splits: [],
    postings,
    watchlist,
    marketSync,
  };
}

/**
 * @param {any} input parsed JSON (any ledger version)
 * @returns {FinanceSource}
 */
export function validateFinanceSource(input) {
  const data = upgradeFinanceSource(input);
  if (
    !exactKeys(data, ['format', 'version', ...Object.keys(tables)]) ||
    data.format !== FINANCE_SOURCE_FORMAT ||
    data.version !== FINANCE_SOURCE_VERSION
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
      !Object.hasOwn(CURRENCIES, row.currency) ||
      !integer(row.opening, 1e12) ||
      !ACCOUNT_TYPES.includes(row.type) ||
      ![0, 1].includes(row.archived) ||
      !integer(row.sort, 1e9) ||
      !integer(row.creditLimit, 1e12) ||
      row.creditLimit < 0 ||
      !isText(row.groupName, 40) ||
      !isText(row.logo, 300) ||
      accounts.has(row.id) ||
      names.has(key)
    )
      fail('帳戶資料無效／重複');
    accounts.set(row.id, row);
    names.add(key);
  }
  const categories = new Map();
  names.clear();
  for (const row of data.categories) {
    const key = JSON.stringify([
      row.workspace,
      row.kind,
      row.parentId,
      row.name,
    ]);
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !['income', 'expense'].includes(row.kind) ||
      !isText(row.name, 80, false) ||
      row.name.includes('/') ||
      !(row.parentId === null || uuid(row.parentId)) ||
      !isText(row.icon, 16) ||
      !integer(row.sort, 1e9) ||
      ![0, 1].includes(row.archived) ||
      categories.has(row.id) ||
      names.has(key)
    )
      fail('分類資料無效／重複');
    categories.set(row.id, row);
    names.add(key);
  }
  for (const row of categories.values()) {
    if (row.parentId === null) continue;
    const parent = categories.get(row.parentId);
    // One level of sub-categories, same workspace and kind.
    if (
      !parent ||
      parent.parentId !== null ||
      parent.workspace !== row.workspace ||
      parent.kind !== row.kind
    )
      fail('子分類的上層分類無效');
  }
  for (const row of data.transactions) {
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      // `trade`: the cash side of buying or selling an investment.
      !['income', 'expense', 'transfer', 'trade'].includes(row.kind) ||
      !day(row.date) ||
      !isText(row.payee, 200) ||
      !isText(row.category, 161) ||
      !isText(row.memo, 2000) ||
      !isText(row.pageId, 2048) ||
      !TRANSACTION_STATUSES.includes(row.status) ||
      !isText(row.tags, 1000) ||
      !instant(row.updatedAt) ||
      !integer(row.revision) ||
      row.revision < 1 ||
      ![0, 1].includes(row.deleted) ||
      !instant(row.createdAt) ||
      typeof row.requestHash !== 'string' ||
      !/^[a-f0-9]{64}$/.test(row.requestHash) ||
      transactions.has(row.id)
    )
      fail('交易資料無效／重複');
    transactions.set(row.id, { ...row, postings: [], splits: [] });
  }
  for (const row of data.splits) {
    const tx = transactions.get(row.transactionId);
    if (
      !tx ||
      tx.kind === 'transfer' ||
      !integer(row.line, 999) ||
      row.line !== tx.splits.length ||
      !isText(row.category, 161, false) ||
      !integer(row.amount, 1e12) ||
      row.amount <= 0 ||
      !isText(row.memo, 2000)
    )
      fail('分割資料無效或與交易不符');
    tx.splits.push(row);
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
      const sameCurrency =
        postings.length === 2 &&
        accounts.get(postings[0].accountId).currency ===
          accounts.get(postings[1].accountId).currency;
      // Same currency: the two sides balance. Across currencies each side
      // is in its own currency (out negative, in positive).
      if (
        postings.length !== 2 ||
        (sameCurrency
          ? postings[0].amount + postings[1].amount !== 0
          : Math.sign(postings[0].amount) === Math.sign(postings[1].amount)) ||
        tx.category !== ''
      )
        fail('轉帳分錄不平衡');
    } else if (tx.kind === 'trade') {
      if (postings.length !== 1 || tx.category !== '' || tx.splits.length)
        fail('投資交易的分錄無效');
    } else if (
      postings.length !== 1 ||
      (tx.kind === 'income' ? postings[0].amount <= 0 : postings[0].amount >= 0)
    )
      fail('收支分錄數目／方向無效');
    else if (
      tx.splits.length
        ? tx.splits.length < 2 ||
          tx.category !== '' ||
          tx.splits.reduce(
            (/** @type {number} */ sum, /** @type {any} */ split) =>
              sum + split.amount,
            0
          ) !== Math.abs(postings[0].amount)
        : !tx.category
    )
      fail('收支需要分類；分割的金額合計必須等於交易金額');
    const first =
      tx.kind === 'transfer'
        ? postings.find((/** @type {any} */ p) => p.amount < 0)
        : postings[0];
    const other =
      tx.kind === 'transfer'
        ? postings.find((/** @type {any} */ p) => p.amount > 0)
        : null;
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
      // A trade's cash goes either way.
      ...(tx.kind === 'trade' ? { direction: Math.sign(first.amount) } : {}),
      // Only cross-currency transfers hash what arrived.
      ...(other &&
      accounts.get(other.accountId).currency !==
        accounts.get(first.accountId).currency
        ? { toAmount: other.amount }
        : {}),
      // Only split transactions hash their lines (v1 records had none).
      ...(tx.splits.length
        ? {
            splits: tx.splits.map(
              (/** @type {any} */ { category, amount, memo }) => ({
                category,
                amount,
                memo,
              })
            ),
          }
        : {}),
    };
    if (sourceDigest(JSON.stringify(record)) !== tx.requestHash)
      fail('交易內容與去重雜湊不一致，請還原完整紀錄');
  }
  seen.clear();
  for (const row of data.budgets) {
    const key = JSON.stringify([
      row.workspace,
      row.category,
      row.currency,
      row.month,
      row.since,
    ]);
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !isText(row.category, 161) ||
      !Object.hasOwn(CURRENCIES, row.currency) ||
      !(row.month === '' || /^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)) ||
      !integer(row.amount, 1e12) ||
      row.amount < 0 ||
      ![0, 1].includes(row.rollover) ||
      !/^\d{4}-(0[1-9]|1[0-2])$/.test(row.since) ||
      seen.has(key)
    )
      fail('預算資料無效／重複');
    seen.add(key);
  }
  const schedules = new Map();
  for (const row of data.schedules) {
    const from = accounts.get(row.accountId);
    const to = row.toAccountId === null ? null : accounts.get(row.toAccountId);
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !['income', 'expense', 'transfer'].includes(row.kind) ||
      !isText(row.payee, 200) ||
      !isText(row.category, 161) ||
      !isText(row.memo, 2000) ||
      !isText(row.tags, 1000) ||
      !from ||
      from.workspace !== row.workspace ||
      (row.kind === 'transfer'
        ? !to ||
          to.id === from.id ||
          to.currency !== from.currency ||
          to.workspace !== row.workspace
        : row.toAccountId !== null) ||
      !integer(row.amount, 1e12) ||
      row.amount <= 0 ||
      !SCHEDULE_FREQUENCIES.includes(row.frequency) ||
      !integer(row.interval, 999) ||
      row.interval < 1 ||
      !day(row.startDate) ||
      !(
        row.endDate === '' ||
        (day(row.endDate) && row.endDate >= row.startDate)
      ) ||
      ![0, 1].includes(row.autoPost) ||
      ![0, 1].includes(row.active) ||
      schedules.has(row.id)
    )
      fail('排程資料無效／重複');
    schedules.set(row.id, row);
  }
  seen.clear();
  for (const row of data.schedulePosts) {
    const schedule = schedules.get(row.scheduleId);
    const key = JSON.stringify([row.scheduleId, row.date]);
    const tx = row.transactionId ? transactions.get(row.transactionId) : null;
    if (
      !schedule ||
      !day(row.date) ||
      typeof row.transactionId !== 'string' ||
      (row.transactionId && (!tx || tx.workspace !== schedule.workspace)) ||
      seen.has(key)
    )
      fail('排程入帳紀錄無效／重複');
    seen.add(key);
  }
  seen.clear();
  for (const row of data.settings) {
    if (
      !workspace(row.workspace) ||
      !Object.hasOwn(CURRENCIES, row.baseCurrency) ||
      seen.has(row.workspace)
    )
      fail('理財設定無效／重複');
    seen.add(row.workspace);
  }
  seen.clear();
  for (const row of data.rates) {
    const key = JSON.stringify([
      row.workspace,
      row.base,
      row.currency,
      row.date,
    ]);
    if (
      !workspace(row.workspace) ||
      !Object.hasOwn(CURRENCIES, row.base) ||
      !Object.hasOwn(CURRENCIES, row.currency) ||
      row.base === row.currency ||
      !day(row.date) ||
      typeof row.rate !== 'string' ||
      !/^\d{1,9}(\.\d{1,8})?$/.test(row.rate) ||
      !(Number(row.rate) > 0) ||
      !isText(row.source, 200) ||
      seen.has(key)
    )
      fail('匯率資料無效／重複');
    seen.add(key);
  }
  /**
   * @param {unknown} value
   * @param {number} places
   */
  const decimal = (value, places) =>
    typeof value === 'string' &&
    new RegExp(`^\\d{1,12}(\\.\\d{1,${places}})?$`).test(value);
  /** @param {unknown} value */
  const symbol = (value) =>
    typeof value === 'string' && /^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(value);
  seen.clear();
  for (const row of data.trades) {
    const account = accounts.get(row.accountId);
    const tx = row.transactionId ? transactions.get(row.transactionId) : null;
    const positive = decimal(row.quantity, 6) && Number(row.quantity) > 0;
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !account ||
      account.workspace !== row.workspace ||
      !symbol(row.symbol) ||
      !isText(row.name, 100) ||
      !day(row.date) ||
      !TRADE_KINDS.includes(row.kind) ||
      !decimal(row.quantity, 6) ||
      !decimal(row.price, 8) ||
      !integer(row.amount, 1e12) ||
      row.amount < 0 ||
      !integer(row.fee, 1e12) ||
      row.fee < 0 ||
      !isText(row.memo, 2000) ||
      !instant(row.createdAt) ||
      seen.has(row.id) ||
      // Buys and sells move cash through a `trade`; dividends are income.
      (['buy', 'sell'].includes(row.kind)
        ? !positive || !(Number(row.price) > 0) || !tx || tx.kind !== 'trade'
        : row.kind === 'dividend'
          ? row.amount <= 0 || !tx || tx.kind !== 'income'
          : !positive || row.amount !== 0 || row.transactionId !== '')
    )
      fail('投資紀錄無效或缺少對應交易');
    seen.add(row.id);
  }
  seen.clear();
  for (const row of data.prices) {
    const key = JSON.stringify([row.workspace, row.symbol, row.date]);
    if (
      !workspace(row.workspace) ||
      !symbol(row.symbol) ||
      !day(row.date) ||
      !decimal(row.price, 8) ||
      !(Number(row.price) > 0) ||
      !isText(row.source, 200) ||
      ![row.open, row.high, row.low].every(
        (value) => value === '' || (decimal(value, 8) && Number(value) > 0)
      ) ||
      !(row.volume === '' || /^\d{1,15}$/.test(String(row.volume))) ||
      seen.has(key)
    )
      fail('價格資料無效／重複');
    seen.add(key);
  }
  seen.clear();
  for (const row of data.reconciliations) {
    const account = accounts.get(row.accountId);
    if (
      !uuid(row.id) ||
      !account ||
      account.workspace !== row.workspace ||
      !day(row.date) ||
      !integer(row.balance, 1e12) ||
      !instant(row.createdAt) ||
      seen.has(row.id)
    )
      fail('對帳紀錄無效／重複');
    seen.add(row.id);
  }
  const imports = new Map();
  for (const row of data.imports) {
    const account = accounts.get(row.accountId);
    if (
      !uuid(row.id) ||
      !account ||
      account.workspace !== row.workspace ||
      !isText(row.fileName, 200) ||
      !instant(row.createdAt) ||
      imports.has(row.id)
    )
      fail('匯入紀錄無效／重複');
    imports.set(row.id, row);
  }
  seen.clear();
  for (const row of data.importRows) {
    const batch = imports.get(row.importId);
    const tx = transactions.get(row.transactionId);
    if (
      !batch ||
      !tx ||
      tx.workspace !== batch.workspace ||
      seen.has(row.transactionId)
    )
      fail('匯入明細無效／重複');
    seen.add(row.transactionId);
  }
  seen.clear();
  for (const row of data.receipts) {
    const key = JSON.stringify([row.transactionId, row.file]);
    if (
      !transactions.has(row.transactionId) ||
      typeof row.file !== 'string' ||
      !RECEIPT_FILE.test(row.file) ||
      !isText(row.name, 200, false) ||
      !integer(row.size, 50 * 1024 * 1024) ||
      row.size <= 0 ||
      !instant(row.createdAt) ||
      seen.has(key)
    )
      fail('收據紀錄無效／重複');
    seen.add(key);
  }
  seen.clear();
  for (const row of data.rules) {
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !isText(row.keyword, 100, false) ||
      !['', 'income', 'expense'].includes(row.kind) ||
      !isText(row.category, 161, false) ||
      !instant(row.createdAt) ||
      seen.has(row.id)
    )
      fail('分類規則無效／重複');
    seen.add(row.id);
  }
  seen.clear();
  for (const row of data.goals) {
    const linked = row.accountId === null ? null : accounts.get(row.accountId);
    if (
      !uuid(row.id) ||
      !workspace(row.workspace) ||
      !isText(row.name, 80, false) ||
      !Object.hasOwn(CURRENCIES, row.currency) ||
      !integer(row.target, 1e12) ||
      row.target <= 0 ||
      !(row.targetDate === '' || day(row.targetDate)) ||
      (row.accountId !== null &&
        (!linked ||
          linked.workspace !== row.workspace ||
          linked.currency !== row.currency)) ||
      !integer(row.saved, 1e12) ||
      row.saved < 0 ||
      ![0, 1].includes(row.archived) ||
      !instant(row.createdAt) ||
      seen.has(row.id)
    )
      fail('儲蓄目標無效／重複');
    seen.add(row.id);
  }
  seen.clear();
  for (const row of data.watchlist) {
    const key = JSON.stringify([row.workspace, row.symbol]);
    if (
      !workspace(row.workspace) ||
      typeof row.symbol !== 'string' ||
      !/^(?:[0-9][A-Z0-9]{3,5}|[A-Z][A-Z0-9.-]{0,9})$/.test(row.symbol) ||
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
/** @param {FinanceDb} db */
export function dumpFinanceSource(db) {
  /** @type {Record<string, unknown>} */
  const value = {
    format: FINANCE_SOURCE_FORMAT,
    version: FINANCE_SOURCE_VERSION,
  };
  for (const [key, [table, columns, order]] of Object.entries(tables))
    value[key] = db
      .prepare(`SELECT ${columns.join(',')} FROM ${table} ORDER BY ${order}`)
      .all();
  return validateFinanceSource(value);
}
/**
 * @param {FinanceDb} db
 * @param {any} value a ledger; validated (and upgraded) first
 */
export function importFinanceSource(db, value) {
  value = validateFinanceSource(value);
  for (const table of [
    'goals',
    'rules',
    'receipts',
    'import_rows',
    'imports',
    'reconciliations',
    'prices',
    'trades',
    'rates',
    'settings',
    'schedule_posts',
    'schedules',
    'budgets',
    'splits',
    'postings',
    'transactions',
    'categories',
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
/**
 * @param {string} file
 * @returns {boolean}
 */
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
    if (/** @type {NodeJS.ErrnoException} */ (error).code === 'ENOENT')
      return false;
    throw error;
  }
}
/**
 * @param {string} file
 * @param {string} contents
 */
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
/** @param {unknown} value */
const encode = (value) => `${JSON.stringify(value, null, 2)}\n`;
/** @param {string} root */
export function createFinanceSource(root) {
  const directory = path.join(root, 'finance');
  if (!regular(directory, true)) {
    fs.mkdirSync(directory, { mode: 0o700, recursive: true });
    regular(directory, true);
  }
  const file = path.join(directory, 'ledger.json'),
    marker = path.join(directory, 'manifest.json'),
    pages = path.join(root, 'pages');
  /** @param {'ledger.json' | 'split'} source */
  const writeManifest = (source) =>
    atomicFile(
      marker,
      encode({ format: FINANCE_SOURCE_FORMAT, version: 1, source })
    );
  /** @returns {false | 'ledger.json' | 'split'} */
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
      !['ledger.json', 'split'].includes(value.source)
    )
      fail('manifest.json 版本／格式無效');
    return value.source;
  }
  /** Every `pages/<workspace>/.finance/` file, keyed `<workspace>/<path>`. */
  function splitFiles() {
    /** @type {Map<string, string>} */
    const files = new Map();
    if (!regular(pages, true)) return files;
    /** @param {string} folder @param {string} key */
    const walk = (folder, key) => {
      for (const entry of fs.readdirSync(folder).sort()) {
        if (entry.startsWith('.') || entry.endsWith('.tmp')) continue;
        // Receipt images live beside the ledger but are not part of it.
        if (folder.endsWith('.finance') && entry === 'receipts') continue;
        const full = path.join(folder, entry);
        const info = fs.lstatSync(full);
        if (info.isSymbolicLink()) fail(`${key}/${entry} 不可為連結`);
        if (info.isDirectory()) walk(full, `${key}/${entry}`);
        else if (info.isFile())
          files.set(`${key}/${entry}`, fs.readFileSync(full, 'utf8'));
      }
    };
    for (const workspace of fs.readdirSync(pages).sort()) {
      const folder = path.join(pages, workspace, '.finance');
      if (!/^[a-z0-9-]{1,80}$/.test(workspace)) continue;
      if (!regular(folder, true)) continue;
      walk(folder, workspace);
    }
    return files;
  }
  /** @param {Map<string, string>} files */
  const filesDigest = (files) =>
    sourceDigest(
      [...files]
        .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
        .map(([key, text]) => `${key}\0${sourceDigest(text)}\n`)
        .join('')
    );
  function read() {
    if (manifest() === 'split') {
      const files = splitFiles();
      return { value: joinFinanceSource(files), digest: filesDigest(files) };
    }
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
  /**
   * Write only the files that changed, then remove ledger files that are gone
   * (an emptied month). Each file is atomic; a crash part-way leaves a stale
   * cache that the next refresh rebuilds from the files.
   * @param {Map<string, string>} next
   */
  function writeSplit(next) {
    const current = splitFiles();
    for (const [key, text] of next) {
      if (current.get(key) === text) continue;
      const target = path.join(pages, ...splitKey(key));
      fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
      atomicFile(target, text);
    }
    for (const key of current.keys())
      if (!next.has(key)) fs.unlinkSync(path.join(pages, ...splitKey(key)));
    return filesDigest(next);
  }
  /** `<workspace>/<path>` → path parts under pages/ */
  const splitKey = (/** @type {string} */ key) => {
    const [workspace, ...rest] = key.split('/');
    return [workspace, '.finance', ...rest];
  };
  /**
   * @param {FinanceDb} db
   * @param {string} digest
   */
  const remember = (db, digest) =>
    db
      .prepare(
        'INSERT INTO finance_source_state VALUES(1,?) ON CONFLICT(id) DO UPDATE SET digest=excluded.digest'
      )
      .run(digest);
  /** @type {number | undefined} */
  let dataVersion;
  /** @param {FinanceDb} db */
  function refresh(db, force = false) {
    const source = read();
    // `PRAGMA data_version` always returns one row.
    const currentVersion = /** @type {FinanceRow} */ (
      db.prepare('PRAGMA data_version').get()
    ).data_version;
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
  /** @param {FinanceDb} db */
  function persist(db) {
    const value = dumpFinanceSource(db);
    // Durable source precedes cache COMMIT. A crash can only leave a stale cache.
    const current = read();
    const indexed = db
      .prepare('SELECT digest FROM finance_source_state WHERE id=1')
      .get();
    if (current.digest !== indexed?.digest)
      fail('來源檔在寫入期間改變，請重新載入後重試');
    if (manifest() === 'split') {
      remember(db, writeSplit(splitFinanceSource(value)));
      return;
    }
    const raw = encode(value);
    if (current.digest !== sourceDigest(raw)) atomicFile(file, raw);
    remember(db, sourceDigest(raw));
  }
  /**
   * The ledger moves into each workspace's `.finance/` (or, `toSplit` false,
   * back into ledger.json). Run inside `atomic`, which holds the write lock.
   * The files must join back to exactly the same ledger before the switch.
   * @param {FinanceDb} db
   * @param {boolean} toSplit
   */
  function convert(db, toSplit) {
    const value = dumpFinanceSource(db);
    const mode = manifest();
    if (toSplit && mode === 'split') fail('帳本已經存放在各工作區');
    if (!toSplit && mode !== 'split') fail('帳本已經是 ledger.json');
    if (toSplit) {
      const files = splitFinanceSource(value);
      const same =
        JSON.stringify(canonicalFinanceSource(joinFinanceSource(files))) ===
        JSON.stringify(canonicalFinanceSource(value));
      if (!same) fail('切開後無法組回相同的帳本，未做任何變更');
      if (splitFiles().size) fail('工作區裡已有 .finance 檔案，請先確認後移除');
      const digest = writeSplit(files);
      writeManifest('split');
      remember(db, digest);
      if (regular(file)) fs.renameSync(file, `${file}.migrated`);
    } else {
      const raw = encode(value);
      atomicFile(file, raw);
      writeManifest('ledger.json');
      remember(db, sourceDigest(raw));
      // ledger.json holds everything now; stale .finance files would only mislead.
      writeSplit(new Map());
    }
    return {
      workspaces: new Set(
        [...splitFinanceSource(value).keys()].map((key) => key.split('/')[0])
      ).size,
    };
  }
  /**
   * @param {FinanceDb} db
   * @param {{ legacy?: boolean }} [options]
   */
  function initialize(db, { legacy = false } = {}) {
    const registered = Boolean(
      db.prepare('SELECT 1 FROM finance_source_state WHERE id=1').get()
    );
    const marked = manifest();
    if (marked === 'split') {
      refresh(db, true);
      return;
    }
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
    if (!marked) writeManifest('ledger.json');
  }
  return {
    get file() {
      return manifest() === 'split' ? path.join(pages, '*', '.finance') : file;
    },
    read,
    refresh,
    persist,
    initialize,
    convert,
  };
}
