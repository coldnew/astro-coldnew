// @ts-check
import { ContentError } from '../content/content-store.mjs';
import { barOf } from './finance-market.mjs';
import { today } from './finance-store/values.mjs';
import { TIINGO_URL } from './finance-tiingo.mjs';

/**
 * FIN-MKT02: past daily closes for the symbols in the ledger, so the
 * investment charts and daily changes have data from the first trade on.
 * Taiwan: TWSE's, else TPEx's, per-stock month report (one request per
 * symbol and month). US: Tiingo's price range (one request per symbol).
 * Only symbols and months are sent.
 */
export const TWSE_MONTH_URL =
  'https://www.twse.com.tw/exchangeReport/STOCK_DAY';
export const TPEX_MONTH_URL =
  'https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock';

/** @typedef {{ symbol: string, date: string, price: string, source: string } & import('./finance-market.mjs').Bar} PastClose */

/** @type {(message: string) => never} */
const error = (message) => {
  throw new ContentError(message, 502);
};

/**
 * One month's closes from a TWSE or TPEx month report: `115/11/02` dates,
 * `2,330.00` prices; days without a close (「--」) are skipped.
 *
 * @param {'TWSE' | 'TPEx'} source
 * @param {any} json parsed provider JSON, checked here
 * @param {string} symbol
 * @param {string} month `YYYY-MM` asked for
 * @returns {PastClose[]}
 */
export function parseTaiwanMonth(source, json, symbol, month) {
  const table = source === 'TWSE' ? json : json?.tables?.[0];
  if (source === 'TWSE' && json?.stat !== 'OK') return [];
  const rows = table?.data;
  if (rows === undefined) return [];
  if (!Array.isArray(rows) || rows.length > 31)
    error(`${source} 歷史行情格式無效`);
  const fields = Array.isArray(table.fields) ? table.fields : [];
  const at = fields.findIndex((/** @type {unknown} */ name) =>
    /收盤/.test(String(name))
  );
  if (rows.length && at < 0) error(`${source} 歷史行情缺少收盤價`);
  const column = (/** @type {RegExp} */ pattern) =>
    fields.findIndex((/** @type {unknown} */ name) =>
      pattern.test(String(name).replaceAll(' ', ''))
    );
  const [open, high, low] = [/開盤/, /最高/, /最低/].map(column);
  const shares = column(/成交股數/);
  const lots = column(/成交張數/);
  const closes = [];
  for (const row of rows) {
    const match = /^(\d{2,3})\/(\d{2})\/(\d{2})$/.exec(String(row?.[0] ?? ''));
    if (!match) error(`${source} 歷史交易日期格式無效`);
    const date = `${Number(match[1]) + 1911}-${match[2]}-${match[3]}`;
    if (date.slice(0, 7) !== month || date > today())
      error(`${source} 歷史交易日期無效`);
    const text = String(row[at] ?? '')
      .replaceAll(',', '')
      .trim();
    if (/^-*$/.test(text)) continue;
    if (!/^\d+(\.\d+)?$/.test(text) || !(Number(text) > 0))
      error(`${source} 歷史收盤價格式無效`);
    closes.push({
      symbol,
      date,
      price: Number(text).toFixed(2),
      source: `${source}歷史`,
      ...barOf(
        row[open],
        row[high],
        row[low],
        shares >= 0 ? row[shares] : row[lots],
        shares >= 0 ? 1 : 1000
      ),
    });
  }
  return closes;
}

/**
 * Tiingo's daily prices for one ticker (`close`, not split-adjusted, like
 * the daily sync).
 *
 * @param {any} json parsed provider JSON, checked here
 * @param {string} symbol
 * @returns {PastClose[]}
 */
export function parseTiingoRange(json, symbol) {
  if (!Array.isArray(json) || json.length > 2000)
    error('Tiingo 歷史行情格式無效');
  return json.map((row) => {
    const date = typeof row?.date === 'string' ? row.date.slice(0, 10) : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today())
      error('Tiingo 歷史交易日期無效');
    if (typeof row.close !== 'number' || !(row.close > 0))
      error('Tiingo 歷史收盤價無效');
    return {
      symbol,
      date,
      price: row.close.toFixed(2),
      source: 'Tiingo歷史',
      ...barOf(row.open, row.high, row.low, row.volume),
    };
  });
}

/**
 * @param {typeof fetch} fetchImpl
 * @param {string} url
 * @param {string} source
 * @param {Record<string, string>} [headers]
 */
async function getJson(fetchImpl, url, source, headers = {}) {
  let response;
  try {
    response = await fetchImpl(url, {
      signal: AbortSignal.timeout(20000),
      headers: { Accept: 'application/json', ...headers },
    });
  } catch {
    error(`無法連線到 ${source}，請稍後再試`);
  }
  if (response.status === 404) return null;
  if (response.status === 429) error(`${source} 請求次數已達上限，請稍後再試`);
  if (!response.ok) error(`${source} 暫時無法使用（HTTP ${response.status}）`);
  const text = await response.text();
  if (text.length > 1_000_000) error(`${source} 回應過大`);
  try {
    return JSON.parse(text);
  } catch {
    error(`${source} 回應不是有效 JSON`);
  }
}

/**
 * Fetches missing past closes for the workspace's traded symbols, newest
 * months first, with at most `budget` requests; call again to continue.
 * A Taiwan symbol stops at the first month neither exchange has (before
 * it was listed).
 *
 * @param {{ historyNeeds: (workspace: string, on: string) => { symbol: string, currency: string, months: string[] }[], savePrices: (workspace: string, rows: PastClose[]) => number }} store
 * @param {string} workspace
 * @param {{ fetchImpl?: typeof fetch, env?: { TIINGO_API_KEY?: string }, budget?: number, pause?: number }} [options]
 *   `pause` ms between Taiwan requests (TWSE blocks rapid callers)
 */
export async function backfillPrices(
  store,
  workspace,
  { fetchImpl = fetch, env = process.env, budget = 12, pause = 1500 } = {}
) {
  const on = today();
  const needs = store.historyNeeds(workspace, on);
  let requests = 0;
  let saved = 0;
  /** @type {string[]} */
  const errors = [];
  /** @type {string[]} symbols with nothing on either exchange this run */
  const done = [];
  const wait = () =>
    pause ? new Promise((resolve) => setTimeout(resolve, pause)) : undefined;
  for (const need of needs) {
    if (!need.months.length || requests >= budget) continue;
    try {
      if (need.currency === 'USD') {
        if (!env.TIINGO_API_KEY) {
          errors.push(`補 ${need.symbol} 歷史價格需要 Tiingo API 金鑰`);
          continue;
        }
        requests++;
        const ticker = encodeURIComponent(
          need.symbol.replaceAll('.', '-').toLowerCase()
        );
        const json = await getJson(
          fetchImpl,
          `${TIINGO_URL}/${ticker}/prices?startDate=${need.months[0]}-01&endDate=${on}`,
          'Tiingo',
          { Authorization: `Token ${env.TIINGO_API_KEY}` }
        );
        if (json === null) errors.push(`Tiingo 找不到 ${need.symbol}`);
        else
          saved += store.savePrices(
            workspace,
            parseTiingoRange(json, need.symbol)
          );
        continue;
      }
      if (need.currency !== 'TWD') continue;
      /** @type {'TWSE' | 'TPEx' | ''} */
      let exchange = '';
      for (const month of [...need.months].reverse()) {
        if (requests >= budget) break;
        const [y, m] = month.split('-');
        /** @type {PastClose[]} */
        let closes = [];
        for (const source of /** @type {const} */ (['TWSE', 'TPEx'])) {
          if (exchange && exchange !== source) continue;
          if (requests >= budget) break;
          if (requests) await wait();
          requests++;
          const url =
            source === 'TWSE'
              ? `${TWSE_MONTH_URL}?response=json&date=${y}${m}01&stockNo=${encodeURIComponent(need.symbol)}`
              : `${TPEX_MONTH_URL}?response=json&code=${encodeURIComponent(need.symbol)}&date=${y}%2F${m}%2F01`;
          closes = parseTaiwanMonth(
            source,
            await getJson(fetchImpl, url, source),
            need.symbol,
            month
          );
          if (closes.length) {
            exchange = source;
            break;
          }
        }
        if (!closes.length) {
          done.push(need.symbol);
          break;
        }
        saved += store.savePrices(workspace, closes);
      }
    } catch (cause) {
      errors.push(
        cause instanceof ContentError
          ? cause.message
          : `${need.symbol} 歷史價格下載失敗`
      );
    }
  }
  const after = store.historyNeeds(workspace, on);
  return {
    saved,
    requests,
    // Months still missing, not counting symbols that ran out of listing.
    remaining: after
      .filter((need) => !done.includes(need.symbol))
      .reduce((sum, need) => sum + need.months.length, 0),
    ...(errors.length ? { error: [...new Set(errors)].join('；') } : {}),
  };
}
