// @ts-check
import { ContentError } from './content-store.mjs';
import { today } from './finance-store/values.mjs';

/**
 * Public price history for a TWSE listed stock, for blog charts. It never
 * touches a workspace or the ledger: only the symbol leaves the machine.
 */
export const TWSE_MONTH_URL =
  'https://www.twse.com.tw/rwd/zh/afterTrading/STOCK_DAY';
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
 * Closes for the last `months` months (this one included), oldest first;
 * past six months, one close per week (the week's last trading day).
 *
 * @param {unknown} value symbol
 * @param {unknown} span months, 1–24
 * @param {{ fetchImpl?: typeof fetch, on?: string, pause?: number }} [options]
 */
export async function twseHistory(value, span, options = {}) {
  const { fetchImpl = fetch, on = today(), pause = 400 } = options;
  const symbol = String(value ?? '')
    .trim()
    .toUpperCase();
  if (!SYMBOL.test(symbol))
    error('請輸入四至六位 TWSE 上市代號，例如 2330 或 0050', 400);
  const months = Math.min(
    Math.max(Math.trunc(Number(span)) || 6, 1),
    MAX_MONTHS
  );
  const [year, month] = on.split('-').map(Number);
  let name = '';
  /** @type {[string, string][]} */
  let rows = [];
  for (let back = months - 1; back >= 0; back--) {
    const first = new Date(Date.UTC(year, month - 1 - back, 1));
    const key = `${symbol}:${first.toISOString().slice(0, 7)}`;
    let part = cache.get(key);
    if (!part) {
      const url = new URL(TWSE_MONTH_URL);
      url.searchParams.set(
        'date',
        first.toISOString().slice(0, 10).replaceAll('-', '')
      );
      url.searchParams.set('stockNo', symbol);
      url.searchParams.set('response', 'json');
      let response;
      try {
        response = await fetchImpl(url, {
          signal: AbortSignal.timeout(15000),
          headers: { Accept: 'application/json' },
        });
      } catch {
        error('無法連線到 TWSE，請稍後再試');
      }
      if (!response.ok) error(`TWSE 暫時無法使用（HTTP ${response.status}）`);
      const text = await response.text();
      if (text.length > 200_000) error('TWSE 回應過大');
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        // TWSE answers rate limiting with an HTML page.
        error('TWSE 暫時拒絕請求，請稍後再試');
      }
      part = parseTwseMonth(json, symbol);
      // Only finished months are final.
      if (back > 0) cache.set(key, part);
      if (back > 0 && pause) await new Promise((r) => setTimeout(r, pause));
    }
    name = part.name || name;
    rows = rows.concat(part.rows);
  }
  if (!rows.length)
    error(`找不到 ${symbol} 的 TWSE 行情，請確認為上市股票`, 404);
  if (months > 6) rows = weekly(rows);
  return {
    symbol,
    name,
    source: 'TWSE',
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
