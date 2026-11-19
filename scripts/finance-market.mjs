// @ts-check
import { ContentError } from './content-store.mjs';
import { today } from './finance-store/values.mjs';
import { moneyMinor } from './finance-store.mjs';
export const TWSE_DAILY_URL =
  'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';

/** @import { createFinanceStore } from './finance-store.mjs' */
/**
 * One daily close for a watched symbol.
 *
 * @typedef {{ symbol: string, name: string, priceMinor: number, tradeDate: string }} TwseQuote
 */

/** @type {(message: string) => never} */
const error = (message) => {
  throw new ContentError(message, 502);
};
/**
 * The closes of `symbols` from TWSE's daily report.
 *
 * @param {any} rows parsed provider JSON, checked here
 * @param {string[]} symbols
 * @returns {TwseQuote[]}
 */
export function parseTwse(rows, symbols) {
  if (!Array.isArray(rows) || rows.length > 30000)
    error('TWSE 行情資料格式無效');
  const wanted = new Set(symbols),
    found = new Set();
  const quotes = [];
  for (const row of rows) {
    if (!wanted.has(row.Code)) continue;
    if (found.has(row.Code)) error('TWSE 行情代號重複');
    found.add(row.Code);
    if (typeof row.Date !== 'string' || !/^\d{7}$/.test(row.Date))
      error('TWSE 交易日期格式無效');
    const year = String(Number(row.Date.slice(0, 3)) + 1911);
    const tradeDate = `${year}-${row.Date.slice(3, 5)}-${row.Date.slice(5)}`;
    if (
      Number.isNaN(Date.parse(`${tradeDate}T00:00:00Z`)) ||
      new Date(`${tradeDate}T00:00:00Z`).toISOString().slice(0, 10) !==
        tradeDate ||
      // Dates are local calendar dates: a trade date after today is invalid.
      tradeDate > today()
    )
      error('TWSE 交易日期無效');
    if (
      typeof row.Name !== 'string' ||
      !row.Name.trim() ||
      row.Name.length > 100
    )
      error('TWSE 股票名稱無效');
    if (row.ClosingPrice === '--' || row.ClosingPrice === '')
      error(`TWSE ${row.Code} 沒有可用收盤價，保留上次資料`);
    let priceMinor;
    try {
      priceMinor = moneyMinor(row.ClosingPrice?.replaceAll(',', ''), 'TWD');
    } catch {
      error('TWSE 收盤價格式無效');
    }
    if (!priceMinor) error('TWSE 收盤價必須大於零');
    quotes.push({
      symbol: row.Code,
      name: row.Name.trim(),
      priceMinor,
      tradeDate,
    });
  }
  if (quotes.length !== wanted.size)
    error(`TWSE 未回傳全部觀察代號，請確認為上市股票；保留上次資料`);
  return quotes;
}
/**
 * Downloads today's closes for the workspace's watchlist and saves them.
 *
 * @param {Pick<Awaited<ReturnType<typeof createFinanceStore>>, 'snapshot' | 'saveQuotes'>} store
 * @param {string} workspace
 * @param {typeof fetch} [fetchImpl]
 */
export async function syncTwse(store, workspace, fetchImpl = fetch) {
  const data = store.snapshot(workspace, today().slice(0, 7));
  if (!data.watchlist.length)
    throw new ContentError('請先新增 TWSE 上市股票代號');
  if (data.watchlist.length > 100)
    throw new ContentError('第一版最多同步 100 檔股票');
  if (data.sync && Date.now() - Date.parse(data.sync.attemptedAt) < 30000)
    throw new ContentError('請至少間隔 30 秒再同步', 429);
  store.saveQuotes(workspace, [], '上次同步尚未完成');
  try {
    const response = await fetchImpl(TWSE_DAILY_URL, {
      signal: AbortSignal.timeout(15000),
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) error(`TWSE 暫時無法使用（HTTP ${response.status}）`);
    let bytes = 0;
    /** @type {Uint8Array[]} */
    const chunks = [];
    // A response without a body throws a TypeError here, which the catch
    // below reports as a failed download.
    for await (const chunk of /** @type {ReadableStream<Uint8Array>} */ (
      response.body
    )) {
      bytes += chunk.length;
      if (bytes > 3 * 1024 * 1024) error('TWSE 回應過大');
      chunks.push(chunk);
    }
    let rows;
    try {
      rows = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    } catch {
      error('TWSE 回應不是有效 JSON');
    }
    const quotes = parseTwse(
      rows,
      data.watchlist.map((item) => item.symbol)
    );
    // Refuse to replace newer successful observations with older provider data.
    if (
      quotes.some((quote) =>
        data.watchlist.some(
          (old) =>
            old.symbol === quote.symbol &&
            old.tradeDate &&
            quote.tradeDate < old.tradeDate
        )
      )
    )
      error('TWSE 回傳較舊行情，保留上次資料');
    store.saveQuotes(workspace, quotes);
    return { updated: quotes.length, provider: 'TWSE', kind: 'daily-close' };
  } catch (cause) {
    const message =
      cause instanceof ContentError
        ? cause.message
        : 'TWSE 行情下載失敗，請稍後重試';
    store.saveQuotes(workspace, [], message);
    throw new ContentError(message, 502);
  }
}
