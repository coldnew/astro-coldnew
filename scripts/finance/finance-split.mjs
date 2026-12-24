// @ts-check
import { ContentError } from '../content/content-store.mjs';
import {
  FINANCE_SOURCE_FORMAT,
  FINANCE_SOURCE_VERSION,
  FINANCE_TABLES,
  upgradeFinanceSource,
  validateFinanceSource,
} from './finance-source.mjs';

/**
 * The ledger as plain-text files inside each workspace (`.finance/`), one
 * row per line so Git diffs and merges work per entry:
 *
 *   manifest.json                  format and source version
 *   accounts.jsonl, categories.jsonl, … one row per line, no `workspace`
 *   transactions/2026-12.jsonl     a transaction with its postings, splits, receipts
 *   schedules.jsonl, imports.jsonl with their posts / rows
 *   prices/2330.csv                date,price,open,high,low,volume,source
 *   sync.json                      market sync times (changes daily)
 *
 * Paths below are `<workspace>/<file>`, relative to the workspace's `.finance/`.
 */

/** @type {(message: string) => never} */
const fail = (message) => {
  throw new ContentError(`財務來源：${message}`, 409);
};

/**
 * Rows stored inside their parent's line: key → [parent, foreign key, field].
 * @type {Record<string, [string, string, string]>}
 */
const CHILDREN = {
  postings: ['transactions', 'transactionId', 'postings'],
  splits: ['transactions', 'transactionId', 'splits'],
  receipts: ['transactions', 'transactionId', 'receipts'],
  schedulePosts: ['schedules', 'scheduleId', 'posts'],
  importRows: ['imports', 'importId', 'rows'],
};
/** Tables with their own file (or folder) per workspace. */
const SPECIAL = new Set(['transactions', 'prices', 'marketSync']);
const PRICE_COLUMNS = [
  'date',
  'price',
  'open',
  'high',
  'low',
  'volume',
  'source',
];
const SYMBOL = /^[A-Z0-9][A-Z0-9.-]{0,19}$/;
const MONTH = /^\d{4}-\d{2}$/;

/** @param {unknown} a @param {unknown} b */
const compareValue = (a, b) =>
  typeof a === 'number' && typeof b === 'number'
    ? a - b
    : String(a) < String(b)
      ? -1
      : String(a) > String(b)
        ? 1
        : 0;
/** @param {string[]} columns */
const byColumns =
  (columns) =>
  /** @param {Record<string, unknown>} a @param {Record<string, unknown>} b */
  (a, b) => {
    for (const column of columns) {
      const order = compareValue(a[column], b[column]);
      if (order) return order;
    }
    return 0;
  };
/** @param {string} key */
const orderOf = (key) =>
  FINANCE_TABLES[key][2].split(',').filter((column) => column !== 'workspace');
/** @param {Record<string, unknown>} row @param {string[]} drop */
const without = (row, drop) =>
  Object.fromEntries(Object.entries(row).filter(([k]) => !drop.includes(k)));
/** @param {Record<string, unknown>[]} rows */
const jsonl = (rows) => rows.map((row) => `${JSON.stringify(row)}\n`).join('');
/** @param {string} value */
const csvField = (value) =>
  /[",\n\r]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

/**
 * A validated ledger → its files, keyed `<workspace>/<path>`.
 * @param {Record<string, any>} value
 * @returns {Map<string, string>}
 */
export function splitFinanceSource(value) {
  const data = validateFinanceSource(value);
  /** @type {Map<string, Record<string, unknown>[]>} */
  const lines = new Map();
  /** @param {string} file @param {Record<string, unknown>} row */
  const add = (file, row) => {
    const list = lines.get(file) ?? [];
    list.push(row);
    lines.set(file, list);
  };
  /** @type {Map<string, Map<string, Record<string, unknown>[]>>} child field → parent id → rows */
  const children = new Map();
  for (const [key, [, foreign, field]] of Object.entries(CHILDREN)) {
    const byParent = new Map();
    for (const row of [...data[key]].sort(byColumns(orderOf(key)))) {
      const list = byParent.get(row[foreign]) ?? [];
      list.push(without(row, [foreign]));
      byParent.set(row[foreign], list);
    }
    children.set(`${CHILDREN[key][0]}.${field}`, byParent);
  }
  /** @param {string} parent @param {Record<string, any>} row */
  const withChildren = (parent, row) => {
    const line = without(row, ['workspace']);
    for (const [owner, , field] of Object.values(CHILDREN)) {
      if (owner !== parent) continue;
      const rows = children.get(`${owner}.${field}`)?.get(row.id);
      if (rows?.length) line[field] = rows;
    }
    return line;
  };
  const workspaces = new Set();
  for (const key of Object.keys(FINANCE_TABLES)) {
    if (key in CHILDREN) continue;
    const order = key === 'transactions' ? ['date', 'id'] : orderOf(key);
    for (const row of [...data[key]].sort(byColumns(order))) {
      workspaces.add(row.workspace);
      const ws = row.workspace;
      if (key === 'transactions')
        add(
          `${ws}/transactions/${row.date.slice(0, 7)}.jsonl`,
          withChildren(key, row)
        );
      else if (key === 'prices') add(`${ws}/prices/${row.symbol}.csv`, row);
      else if (key === 'marketSync') add(`${ws}/sync.json`, row);
      else add(`${ws}/${key}.jsonl`, withChildren(key, row));
    }
  }
  /** @type {Map<string, string>} */
  const files = new Map();
  for (const ws of [...workspaces].sort())
    files.set(
      `${ws}/manifest.json`,
      `${JSON.stringify({ format: FINANCE_SOURCE_FORMAT, version: FINANCE_SOURCE_VERSION }, null, 2)}\n`
    );
  for (const [file, rows] of [...lines].sort(([a], [b]) => (a < b ? -1 : 1))) {
    if (file.endsWith('.csv'))
      files.set(
        file,
        `${PRICE_COLUMNS.join(',')}\n${rows
          .map(
            (row) =>
              `${PRICE_COLUMNS.map((c) => csvField(String(row[c]))).join(',')}\n`
          )
          .join('')}`
      );
    else if (file.endsWith('/sync.json'))
      files.set(
        file,
        `${JSON.stringify(without(rows[0], ['workspace']), null, 2)}\n`
      );
    else files.set(file, jsonl(rows));
  }
  return files;
}

/** @param {string} text @param {string} file */
function parseCsv(text, file) {
  /** @type {string[][]} */
  const rows = [];
  let row = [''];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        row[row.length - 1] += '"';
        i++;
      } else if (c === '"') quoted = false;
      else row[row.length - 1] += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') row.push('');
    else if (c === '\n') {
      rows.push(row);
      row = [''];
    } else if (c !== '\r') row[row.length - 1] += c;
  }
  if (quoted) fail(`${file} 的引號沒有結束`);
  if (row.length > 1 || row[0]) rows.push(row);
  const [header, ...body] = rows;
  // Columns by name: a folder from an older version may lack newer ones (the upgrade adds them).
  if (
    !header ||
    new Set(header).size !== header.length ||
    header.some((column) => !PRICE_COLUMNS.includes(column))
  )
    fail(`${file} 的標題列必須是 ${PRICE_COLUMNS.join(',')}`);
  return body.map((fields, index) => {
    if (fields.length !== header.length)
      fail(`${file} 第 ${index + 2} 行欄位數不對`);
    return Object.fromEntries(header.map((c, i) => [c, fields[i]]));
  });
}

/**
 * Files keyed `<workspace>/<path>` → the ledger (validated).
 * @param {Map<string, string>} files
 */
export function joinFinanceSource(files) {
  /** One partial ledger per workspace, each upgraded from its own version. */
  /** @type {Map<string, Record<string, any>>} */
  const parts = new Map();
  /** @param {string} ws */
  const part = (ws) => {
    let found = parts.get(ws);
    if (!found) {
      found = {
        format: FINANCE_SOURCE_FORMAT,
        version: FINANCE_SOURCE_VERSION,
      };
      for (const key of Object.keys(FINANCE_TABLES)) found[key] = [];
      parts.set(ws, found);
    }
    return found;
  };
  /** @param {string} text @param {string} file */
  const parseLines = (text, file) => {
    /** @type {Record<string, any>[]} */
    const rows = [];
    for (const [index, line] of text.split('\n').entries()) {
      if (!line.trim()) continue;
      let row;
      try {
        row = JSON.parse(line);
      } catch {}
      if (!row || typeof row !== 'object' || Array.isArray(row))
        fail(`${file} 第 ${index + 1} 行不是有效的 JSON（損壞或有合併衝突）`);
      rows.push(row);
    }
    return rows;
  };
  /** @param {string} parent @param {string} ws @param {Record<string, any>} line */
  const take = (parent, ws, line) => {
    /** @type {Record<string, any>} */
    const row = { ...line, workspace: ws };
    for (const [key, [owner, foreign, field]] of Object.entries(CHILDREN)) {
      if (owner !== parent) continue;
      delete row[field];
      const list = line[field] ?? [];
      if (!Array.isArray(list)) fail(`${ws} 的 ${field} 必須是陣列`);
      for (const child of list)
        part(ws)[key].push({ ...child, [foreign]: line.id });
    }
    part(ws)[parent].push(row);
  };
  for (const [file, text] of files) {
    const slash = file.indexOf('/');
    const ws = file.slice(0, slash);
    const name = file.slice(slash + 1);
    if (slash < 1) fail(`${file} 不在工作區資料夾裡`);
    if (name === 'manifest.json') {
      let manifest;
      try {
        manifest = JSON.parse(text);
      } catch {
        fail(`${file} 損壞或有合併衝突`);
      }
      if (
        manifest?.format !== FINANCE_SOURCE_FORMAT ||
        !Number.isInteger(manifest?.version)
      )
        fail(`${file} 版本／格式無效`);
      part(ws).version = manifest.version;
    } else if (name === 'sync.json') {
      let row;
      try {
        row = JSON.parse(text);
      } catch {
        fail(`${file} 損壞或有合併衝突`);
      }
      part(ws).marketSync.push({ ...row, workspace: ws });
    } else if (name.startsWith('transactions/')) {
      if (!MONTH.test(name.slice(13, -6)) || !name.endsWith('.jsonl'))
        fail(`${file} 檔名必須是 transactions/YYYY-MM.jsonl`);
      for (const line of parseLines(text, file)) take('transactions', ws, line);
    } else if (name.startsWith('prices/')) {
      const symbol = name.slice(7, -4);
      if (!SYMBOL.test(symbol) || !name.endsWith('.csv'))
        fail(`${file} 檔名必須是 prices/代號.csv`);
      for (const row of parseCsv(text, file))
        part(ws).prices.push({ workspace: ws, symbol, ...row });
    } else {
      const key = name.slice(0, -6);
      if (
        !name.endsWith('.jsonl') ||
        !(key in FINANCE_TABLES) ||
        key in CHILDREN ||
        SPECIAL.has(key)
      )
        fail(`${file} 不是帳本檔案`);
      for (const line of parseLines(text, file)) take(key, ws, line);
    }
  }
  /** @type {Record<string, any>} */
  const value = {
    format: FINANCE_SOURCE_FORMAT,
    version: FINANCE_SOURCE_VERSION,
  };
  for (const key of Object.keys(FINANCE_TABLES)) value[key] = [];
  // A workspace folder copied in from an older version is upgraded on its own.
  for (const [ws, data] of parts) {
    if (data.version > FINANCE_SOURCE_VERSION)
      fail(`${ws}/manifest.json 是較新的帳本版本，請先更新程式`);
    const upgraded = upgradeFinanceSource(data);
    for (const key of Object.keys(FINANCE_TABLES))
      value[key].push(...(upgraded[key] ?? []));
  }
  return validateFinanceSource(value);
}

/**
 * Both sides of a round trip in one comparable order.
 * @param {Record<string, any>} value
 */
export function canonicalFinanceSource(value) {
  /** @type {Record<string, unknown>} */
  const out = { format: value.format, version: value.version };
  for (const [key, [, columns, order]] of Object.entries(FINANCE_TABLES))
    out[key] = [...value[key]]
      .map((row) => Object.fromEntries(columns.map((c) => [c, row[c]])))
      .sort(byColumns(order.split(',')));
  return out;
}
