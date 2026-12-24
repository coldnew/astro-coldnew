// @ts-check
import { createHash } from 'node:crypto';
import { localDay } from '../../../src/lib/local-day.mjs';
import { ContentError } from '../../content/content-store.mjs';
import { CURRENCIES } from '../finance-currencies.mjs';

/** Input checks and small values shared by the finance store modules. */

/**
 * Rejects the request with a ContentError (400 unless `status` says so).
 *
 * @type {(message: string, status?: number) => never}
 */
export const fail = (message, status = 400) => {
  throw new ContentError(message, status);
};
/**
 * A request string of at most `max` characters, trimmed.
 *
 * @param {unknown} value
 * @param {number} max
 * @param {string} name
 * @returns {string}
 */
export const text = (value, max, name) => {
  if (typeof value !== 'string' || value.length > max) fail(`${name}格式無效`);
  return value.trim();
};
/**
 * A supported currency code.
 *
 * @param {any} value request input, checked here
 * @returns {string}
 */
export const currency = (value) =>
  Object.hasOwn(CURRENCIES, value) ? value : fail('不支援的幣別');
/**
 * A decimal amount string in minor units of `unit`.
 *
 * @param {unknown} value
 * @param {unknown} unit
 * @param {boolean} [signed]
 * @returns {number}
 */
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
/**
 * A valid `YYYY-MM-DD` calendar date.
 *
 * @param {unknown} value
 * @returns {string}
 */
export const date = (value) => {
  if (
    typeof value !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(Date.parse(`${value}T00:00:00Z`)) ||
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) !== value
  )
    fail('日期無效');
  return value;
};
/**
 * A `YYYY-MM` month.
 *
 * @param {unknown} value
 * @returns {string}
 */
export const financeMonth = (value) => {
  if (typeof value !== 'string' || !/^\d{4}-(0[1-9]|1[0-2])$/.test(value))
    fail('月份格式必須為 YYYY-MM');
  return value;
};
/**
 * A record ID (UUID).
 *
 * @param {unknown} value
 * @returns {string}
 */
export const uuid = (value) =>
  typeof value === 'string' &&
  /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(value)
    ? value
    : fail('紀錄 ID 無效');
/**
 * A total that is still a safe integer.
 *
 * @param {number} value
 * @returns {number}
 */
export const safe = (value) =>
  Number.isSafeInteger(value) ? value : fail('加總金額超出安全範圍');
/**
 * SHA-256 of the value's JSON.
 *
 * @param {unknown} value
 */
export const digest = (value) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex');
/** The user's local calendar date; dates are validated as calendar values. */
export const today = () => localDay();
