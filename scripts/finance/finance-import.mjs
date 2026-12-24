// @ts-check
/**
 * Bank/CSV statement import: parse, map columns, normalise dates and
 * amounts. Plain JS (no TypeScript) so the finance CLIs can load it.
 */
import { ContentError } from '../content/content-store.mjs';

/** @param {string} message */
const fail = (message) => {
  throw new ContentError(message, 400);
};

/**
 * RFC 4180 CSV (quotes, doubled quotes, CRLF, BOM); blank lines dropped.
 * @param {unknown} text
 * @returns {string[][]}
 */
export function parseCsvText(text) {
  const source = String(text ?? '').replace(/^﻿/, '');
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field === '') quoted = true;
    else if (char === ',' || char === '\t') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

export const IMPORT_FIELDS = [
  ['date', '日期'],
  ['amount', '金額（正負號）'],
  ['expense', '支出金額'],
  ['income', '收入金額'],
  ['payee', '對象／摘要'],
  ['category', '分類'],
  ['memo', '備註'],
  ['tags', '標籤'],
];
/** @type {Record<string, RegExp>} */
const GUESSES = {
  date: /日期|交易日|入帳日|date/i,
  amount: /^(金額|amount)$/i,
  expense: /支出|提款|扣款|消費|debit|withdraw/i,
  income: /收入|存款|存入|入帳金額|credit|deposit/i,
  payee: /摘要|說明|對象|商店|店家|payee|description|merchant/i,
  category: /分類|類別|category/i,
  memo: /備註|附言|memo|note/i,
  tags: /標籤|tag/i,
};
/**
 * A column for each field, guessed from the header (or -1).
 * @param {unknown[]} header
 * @returns {Record<string, number>}
 */
export function guessMapping(header) {
  /** @type {Set<number>} */
  const used = new Set();
  /** @type {Record<string, number>} */
  const mapping = {};
  for (const [field] of IMPORT_FIELDS) {
    const at = header.findIndex(
      (name, index) =>
        !used.has(index) && GUESSES[field].test(String(name).trim())
    );
    mapping[field] = at;
    if (at >= 0) used.add(at);
  }
  return mapping;
}

/** @param {number} n */
const pad = (n) => String(n).padStart(2, '0');
/**
 * A date in one of the formats banks use, as YYYY-MM-DD (or '').
 * @param {unknown} value
 * @param {string} [format] `auto`, `ymd`, `roc`, `mdy` or `dmy`
 * @returns {string}
 */
export function normaliseDate(value, format = 'auto') {
  const text = String(value ?? '').trim();
  /** @param {...string} names */
  const allows = (...names) => format === 'auto' || names.includes(format);
  const ymd = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/.exec(text);
  const roc = /^(\d{2,3})[-/.](\d{1,2})[-/.](\d{1,2})(?!\d)/.exec(text);
  const dmy = /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/.exec(text);
  const compact = /^(\d{4})(\d{2})(\d{2})$/.exec(text);
  let parts;
  if (ymd && allows('ymd')) parts = [ymd[1], ymd[2], ymd[3]];
  // 民國年 (ROC): 115/11/07 → 2026-11-07.
  else if (roc && allows('roc'))
    parts = [Number(roc[1]) + 1911, roc[2], roc[3]];
  else if (dmy && allows('mdy', 'dmy'))
    parts =
      format === 'dmy' ? [dmy[3], dmy[2], dmy[1]] : [dmy[3], dmy[1], dmy[2]];
  else if (compact && allows('ymd'))
    parts = [compact[1], compact[2], compact[3]];
  else return '';
  const [y, m, d] = parts;
  const result = `${y}-${pad(Number(m))}-${pad(Number(d))}`;
  const parsed = new Date(`${result}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) &&
    parsed.toISOString().slice(0, 10) === result
    ? result
    : '';
}

/**
 * "1,234.50", "NT$ 80", "(120)", "-30", "＄99" → a signed decimal string,
 * or null when it is not a number. Empty cells are null too.
 * @param {unknown} value
 * @returns {string | null}
 */
export function normaliseAmount(value) {
  let text = String(value ?? '')
    .trim()
    .replace(/[\s,，]/g, '')
    .replace(/^(NT\$|NTD|TWD|USD|US\$|\$|＄|¥|￥|€|£)/i, '');
  if (!text) return null;
  let negative = false;
  if (/^\(.*\)$/.test(text)) {
    negative = true;
    text = text.slice(1, -1);
  }
  if (text.startsWith('-') || text.startsWith('−')) {
    negative = !negative;
    text = text.slice(1);
  } else if (text.startsWith('+')) text = text.slice(1);
  if (!/^\d{1,12}(\.\d{1,8})?$/.test(text)) return null;
  if (Number(text) === 0) return '0';
  return `${negative ? '-' : ''}${text}`;
}

/**
 * Statement rows → transactions to record. `sign`: 'income-positive'
 * (positive amounts are income) or 'expense-positive'. Each row says why
 * it cannot be used, if it cannot.
 * @param {unknown[][]} records statement rows (cells by column)
 * @param {Record<string, number>} mapping column of each field, or -1
 * @param {{ dateFormat?: string, sign?: string }} [options]
 */
export function buildImportRows(
  records,
  mapping,
  { dateFormat = 'auto', sign = 'income-positive' } = {}
) {
  if (!(mapping.date >= 0)) fail('請選擇日期欄位');
  if (
    !(mapping.amount >= 0) &&
    !(mapping.expense >= 0) &&
    !(mapping.income >= 0)
  )
    fail('請選擇金額欄位（或支出／收入欄位）');
  /**
   * @param {unknown[]} record
   * @param {string} field
   */
  const cell = (record, field) =>
    mapping[field] >= 0 ? String(record[mapping[field]] ?? '').trim() : '';
  return records.map((record, index) => {
    const line = index + 1;
    const date = normaliseDate(cell(record, 'date'), dateFormat);
    let signed = null;
    if (mapping.amount >= 0) {
      const amount = normaliseAmount(cell(record, 'amount'));
      if (amount !== null)
        signed =
          sign === 'expense-positive'
            ? amount.startsWith('-')
              ? amount.slice(1)
              : amount === '0'
                ? '0'
                : `-${amount}`
            : amount;
    } else {
      const out = normaliseAmount(cell(record, 'expense'));
      const into = normaliseAmount(cell(record, 'income'));
      if (out && out !== '0')
        signed = out.startsWith('-') ? out.slice(1) : `-${out}`;
      else if (into && into !== '0') signed = into.replace(/^-/, '');
      else if (out === '0' || into === '0') signed = '0';
    }
    const base = {
      line,
      date,
      payee: cell(record, 'payee').slice(0, 200),
      category: cell(record, 'category')
        .replace(/\s*[>›]\s*/g, '/')
        .slice(0, 161),
      memo: cell(record, 'memo').slice(0, 2000),
      tags: cell(record, 'tags').slice(0, 1000),
    };
    if (!date)
      return { ...base, kind: null, amount: '', error: '日期無法辨識' };
    if (signed === null)
      return { ...base, kind: null, amount: '', error: '金額無法辨識' };
    if (signed === '0')
      return { ...base, kind: null, amount: '', error: '金額為零' };
    return {
      ...base,
      kind: signed.startsWith('-') ? 'expense' : 'income',
      amount: signed.replace(/^-/, ''),
      error: '',
    };
  });
}
