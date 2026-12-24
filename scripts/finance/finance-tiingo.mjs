// @ts-check
import { ContentError } from '../content/content-store.mjs';
import { barOf } from './finance-market.mjs';
import { today } from './finance-store/values.mjs';
import { moneyMinor } from './finance-store.mjs';

/**
 * US closes from Tiingo's end-of-day API, for the private finance app
 * only (the free plan is for personal use). Only tickers are sent.
 */
export const TIINGO_URL = 'https://api.tiingo.com/tiingo/daily';
/** A US ticker: starts with a letter (Taiwan codes start with a digit). */
export const US_SYMBOL = /^[A-Z][A-Z0-9.-]{0,9}$/;

/** @import { TwseQuote } from './finance-market.mjs' */

/** @type {(message: string, status?: number) => never} */
const error = (message, status = 502) => {
  throw new ContentError(message, status);
};
/** BRK.B is BRK-B at Tiingo. */
const tickerOf = (/** @type {string} */ symbol) =>
  symbol.replaceAll('.', '-').toLowerCase();

/**
 * The latest close from a Tiingo prices response.
 *
 * @param {any} json parsed provider JSON, checked here
 * @param {string} symbol
 * @param {string} name
 * @returns {TwseQuote & { source: string }}
 */
export function parseTiingo(json, symbol, name) {
  if (!Array.isArray(json) || !json.length)
    error(`Tiingo 沒有 ${symbol} 的收盤價，請確認為美股代號`);
  const row = json[json.length - 1];
  const tradeDate = typeof row?.date === 'string' ? row.date.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tradeDate) || tradeDate > today())
    error('Tiingo 交易日期無效');
  if (typeof row.close !== 'number' || !(row.close > 0))
    error('Tiingo 收盤價無效');
  return {
    symbol,
    name,
    priceMinor: moneyMinor(row.close.toFixed(2), 'USD'),
    tradeDate,
    source: 'Tiingo',
    ...barOf(row.open, row.high, row.low, row.volume),
  };
}

/**
 * Latest closes for US tickers; a missing name is read once from the
 * ticker's metadata.
 *
 * @param {{ symbol: string, name: string }[]} items
 * @param {{ key?: string, fetchImpl?: typeof fetch }} options
 */
export async function tiingoQuotes(items, { key, fetchImpl = fetch }) {
  if (!key) error('要同步美股，請在「設定 → 行情」填寫 Tiingo API 金鑰', 400);
  /** @param {string} url */
  const get = async (url) => {
    let response;
    try {
      response = await fetchImpl(url, {
        signal: AbortSignal.timeout(15000),
        headers: {
          Accept: 'application/json',
          Authorization: `Token ${key}`,
        },
      });
    } catch {
      error('無法連線到 Tiingo，請稍後再試');
    }
    if (response.status === 401 || response.status === 403)
      error('Tiingo 拒絕金鑰，請到「設定 → 行情」確認金鑰');
    if (response.status === 404) return null;
    if (response.status === 429) error('Tiingo 請求次數已達上限，請稍後再試');
    if (!response.ok) error(`Tiingo 暫時無法使用（HTTP ${response.status}）`);
    const text = await response.text();
    if (text.length > 200_000) error('Tiingo 回應過大');
    try {
      return JSON.parse(text);
    } catch {
      error('Tiingo 回應不是有效 JSON');
    }
  };
  const quotes = [];
  for (const item of items) {
    const ticker = encodeURIComponent(tickerOf(item.symbol));
    const prices = await get(`${TIINGO_URL}/${ticker}/prices`);
    if (prices === null)
      error(`Tiingo 找不到 ${item.symbol}，請確認為美股代號`);
    let name = item.name;
    if (!name) {
      const meta = await get(`${TIINGO_URL}/${ticker}`);
      name =
        typeof meta?.name === 'string' ? meta.name.trim().slice(0, 100) : '';
    }
    quotes.push(parseTiingo(prices, item.symbol, name || item.symbol));
  }
  return quotes;
}
