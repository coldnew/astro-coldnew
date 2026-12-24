// @ts-check
/**
 * Currencies the ledger supports, with their decimal places (ISO 4217).
 * Plain JS: the server, the finance CLIs and the browser all import it.
 */
/** @type {[code: string, decimals: number, name: string][]} */
export const CURRENCY_LIST = [
  ['TWD', 2, '新台幣'],
  ['USD', 2, '美元'],
  ['JPY', 0, '日圓'],
  ['EUR', 2, '歐元'],
  ['GBP', 2, '英鎊'],
  ['CNY', 2, '人民幣'],
  ['HKD', 2, '港幣'],
  ['KRW', 0, '韓元'],
  ['SGD', 2, '新加坡幣'],
  ['AUD', 2, '澳幣'],
  ['CAD', 2, '加幣'],
  ['CHF', 2, '瑞士法郎'],
  ['NZD', 2, '紐西蘭幣'],
  ['THB', 2, '泰銖'],
  ['MYR', 2, '馬來西亞令吉'],
  ['VND', 0, '越南盾'],
];
/** @type {Record<string, number>} */
export const CURRENCIES = Object.fromEntries(
  CURRENCY_LIST.map(([code, decimals]) => [code, decimals])
);
/** @param {string} code */
export const currencyName = (code) =>
  CURRENCY_LIST.find(([item]) => item === code)?.[2] ?? code;
