// @ts-check
import { ContentError } from '../content/content-store.mjs';
import { today } from '../finance/finance-store/values.mjs';

/**
 * Public price history for a TWSE listed or TPEx (OTC) stock, for blog charts. It never
 * touches a workspace or the ledger: only the symbol leaves the machine.
 */
export const TWSE_MONTH_URL =
  'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY';
export const TPEX_MONTH_URL =
  'https://www.tpex.org.tw/www/zh-tw/afterTrading/tradingStock';
const SYMBOL = /^[0-9][A-Z0-9]{3,5}$/;
const MAX_MONTHS = 24;
/** Past months do not change: kept for the life of the server. */
const cache = new Map();

/** @type {(message: string, status?: number) => never} */
const error = (message, status = 502) => {
  throw new ContentError(message, status);
};

/**
 * One month of TWSE daily trading for a stock: its name and closes.
 * A month without trading (before listing, or not yet) has no rows.
 *
 * @param {any} json parsed provider JSON, checked here
 * @param {string} symbol
 * @returns {{ name: string, rows: [string, string][] }}
 */
export function parseTwseMonth(json, symbol) {
  if (!json || typeof json !== 'object') error('TWSE 行情資料格式無效');
  if (json.stat !== 'OK') return { name: '', rows: [] };
  const fields = Array.isArray(json.fields) ? json.fields : [];
  const dateAt = fields.indexOf('日期');
  const closeAt = fields.indexOf('收盤價');
  if (dateAt < 0 || closeAt < 0 || !Array.isArray(json.data))
    error('TWSE 行情資料格式無效');
  /** @type {string} */
  const title = typeof json.title === 'string' ? json.title : '';
  const name =
    title
      .split(/\s+/)
      .find((_part, i, parts) => parts[i - 1] === symbol)
      ?.slice(0, 40) ?? '';
  /** @type {[string, string][]} */
  const rows = [];
  for (const row of json.data.slice(0, 31)) {
    const match = /^(\d{2,3})\/(\d{2})\/(\d{2})$/.exec(String(row?.[dateAt]));
    if (!match) error('TWSE 交易日期格式無效');
    const close = String(row[closeAt]).replaceAll(',', '').trim();
    // Days without a trade show "--".
    if (!/^\d+(\.\d+)?$/.test(close)) continue;
    const date = `${Number(match[1]) + 1911}-${match[2]}-${match[3]}`;
    rows.push([date, String(Number(close))]);
  }
  return { name, rows };
}

/**
 * One month of TPEx (OTC) daily trading for a stock. Same layout as
 * TWSE's, in `tables[0]`; a stock not traded there has no rows.
 *
 * @param {any} json parsed provider JSON, checked here
 * @returns {{ name: string, rows: [string, string][] }}
 */
export function parseTpexMonth(json) {
  if (!json || typeof json !== 'object') error('TPEx 行情資料格式無效');
  const table = Array.isArray(json.tables) ? json.tables[0] : null;
  if (!table || !Array.isArray(table.data) || !table.data.length)
    return { name: '', rows: [] };
  // "日 期" and "收盤" here are TWSE's "日期" and "收盤價".
  const fields = Array.isArray(table.fields)
    ? table.fields.map((/** @type {unknown} */ f) => {
        const field = String(f).replace(/\s+/g, '');
        return field === '收盤' ? '收盤價' : field;
      })
    : [];
  const { rows } = parseTwseMonth(
    { stat: 'OK', title: '', fields, data: table.data },
    ''
  );
  /** @type {string} */
  const name = typeof json.name === 'string' ? json.name.trim() : '';
  return { name: name.slice(0, 40), rows };
}

/** @typedef {'TWSE' | 'TPEx'} Market */
/** @type {Record<Market, { label: string, url: (symbol: string, first: Date) => URL, parse: (json: any, symbol: string) => { name: string, rows: [string, string][] } }>} */
const MARKETS = {
  TWSE: {
    label: 'TWSE',
    url: (symbol, first) => {
      const url = new URL(TWSE_MONTH_URL);
      url.searchParams.set(
        'date',
        first.toISOString().slice(0, 10).replaceAll('-', '')
      );
      url.searchParams.set('stockNo', symbol);
      url.searchParams.set('response', 'json');
      return url;
    },
    parse: parseTwseMonth,
  },
  TPEx: {
    label: 'TPEx',
    url: (symbol, first) => {
      const url = new URL(TPEX_MONTH_URL);
      url.searchParams.set('code', symbol);
      url.searchParams.set(
        'date',
        first.toISOString().slice(0, 10).replaceAll('-', '/')
      );
      url.searchParams.set('response', 'json');
      return url;
    },
    parse: (json) => parseTpexMonth(json),
  },
};

/**
 * Closes for the last `months` months (this one included), oldest first;
 * past six months, one close per week (the week's last trading day).
 * Without `market`, a stock not found on TWSE in the last two months is
 * looked up on TPEx.
 *
 * @param {unknown} value symbol
 * @param {unknown} span months, 1–24
 * @param {{ fetchImpl?: typeof fetch, on?: string, pause?: number, market?: unknown }} [options]
 */
export async function marketHistory(value, span, options = {}) {
  const { fetchImpl = fetch, on = today(), pause = 400 } = options;
  const symbol = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!SYMBOL.test(symbol))
    error('請輸入四至六位上市或上櫃代號，例如 2330、0050 或 6488', 400);
  if (options.market && !(String(options.market) in MARKETS))
    error('市場只能是 TWSE 或 TPEx', 400);
  const months = Math.min(
    Math.max(Math.trunc(Number(span)) || 6, 1),
    MAX_MONTHS
  );
  const [year, month] = on.split('-').map(Number);
  /** @param {number} back months before this one */
  const firstOf = (back) => new Date(Date.UTC(year, month - 1 - back, 1));
  let calls = 0;
  /** This request's months, the current one included. */
  const seen = new Map();
  /**
   * @param {Market} market
   * @param {number} back
   */
  const fetchMonth = async (market, back) => {
    const first = firstOf(back);
    const key = `${market}:${symbol}:${first.toISOString().slice(0, 7)}`;
    const cached = seen.get(key) ?? cache.get(key);
    if (cached) return cached;
    const { label, url, parse } = MARKETS[market];
    if (calls++ && pause) await new Promise((r) => setTimeout(r, pause));
    let response;
    try {
      response = await fetchImpl(url(symbol, first), {
        signal: AbortSignal.timeout(15000),
        headers: { Accept: 'application/json' },
      });
    } catch {
      error(`無法連線到 ${label}，請稍後再試`);
    }
    if (!response.ok) error(`${label} 暫時無法使用（HTTP ${response.status}）`);
    const text = await response.text();
    if (text.length > 200_000) error(`${label} 回應過大`);
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      // Rate limiting answers with an HTML page.
      error(`${label} 暫時拒絕請求，請稍後再試`);
    }
    const part = parse(json, symbol);
    seen.set(key, part);
    // Only finished months are final.
    if (back > 0) cache.set(key, part);
    return part;
  };
  /** @type {Market | undefined} */
  let market = options.market
    ? /** @type {Market} */ (String(options.market))
    : undefined;
  if (!market)
    for (const candidate of /** @type {Market[]} */ (['TWSE', 'TPEx'])) {
      // The current month can be empty on its first days.
      const recent = [0, ...(months > 1 ? [1] : [])];
      let found = false;
      for (const back of recent)
        if ((await fetchMonth(candidate, back)).rows.length) found = true;
      if (found) {
        market = candidate;
        break;
      }
    }
  if (!market) error(`找不到 ${symbol} 的上市或上櫃行情，請確認代號`, 404);
  let name = '';
  /** @type {[string, string][]} */
  let rows = [];
  for (let back = months - 1; back >= 0; back--) {
    const part = await fetchMonth(market, back);
    name = part.name || name;
    rows = rows.concat(part.rows);
  }
  if (!rows.length)
    error(`找不到 ${symbol} 的 ${MARKETS[market].label} 行情，請確認代號`, 404);
  if (months > 6) rows = weekly(rows);
  return {
    symbol,
    name,
    source: market,
    asOf: rows[rows.length - 1][0],
    prices: rows,
  };
}

/**
 * The last close of each week (Monday to Sunday), plus the very last.
 *
 * @param {[string, string][]} rows
 */
function weekly(rows) {
  /** @param {string} date */
  const week = (date) => {
    const day = new Date(`${date}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
    return day.toISOString().slice(0, 10);
  };
  return rows.filter(
    (row, i) => i === rows.length - 1 || week(rows[i + 1][0]) !== week(row[0])
  );
}
