// @ts-check
import { ContentError } from '../content/content-store.mjs';
import { today } from './finance-store/values.mjs';
import { moneyMinor } from './finance-store.mjs';
import { tiingoQuotes, US_SYMBOL } from './finance-tiingo.mjs';
export const TWSE_DAILY_URL =
  'https://openapi.twse.com.tw/v1/exchangeReport/STOCK_DAY_ALL';

/** @import { createFinanceStore } from './finance-store.mjs' */
/**
 * One daily close for a watched symbol.
 *
 * @typedef {{ symbol: string, name: string, priceMinor: number, tradeDate: string } & Partial<Bar>} TwseQuote
 */
/**
 * The day's open, high, low ('2330.00') and volume in shares ('23705444');
 * '' when the provider has none or sends something unreadable.
 *
 * @typedef {{ open: string, high: string, low: string, volume: string }} Bar
 */
/**
 * @param {unknown} open
 * @param {unknown} high
 * @param {unknown} low
 * @param {unknown} volume
 * @param {number} [lot] shares per unit of `volume` (TPEx month reports count 張)
 * @returns {Bar}
 */
export function barOf(open, high, low, volume, lot = 1) {
  const price = (/** @type {unknown} */ value) => {
    const text = String(value ?? '')
      .replaceAll(',', '')
      .trim();
    return /^\d+(\.\d+)?$/.test(text) && Number(text) > 0
      ? Number(text).toFixed(2)
      : '';
  };
  const shares = String(volume ?? '')
    .replaceAll(',', '')
    .trim();
  return {
    open: price(open),
    high: price(high),
    low: price(low),
    volume: /^\d{1,12}$/.test(shares) ? String(Number(shares) * lot) : '',
  };
}

/** @type {(message: string) => never} */
const error = (message) => {
  throw new ContentError(message, 502);
};
export const TPEX_DAILY_URL =
  'https://www.tpex.org.tw/openapi/v1/tpex_mainboard_daily_close_quotes';
/** Listed (TWSE) and OTC (TPEx) daily reports: same shape, other names. */
const TAIWAN = {
  TWSE: {
    url: TWSE_DAILY_URL,
    code: 'Code',
    name: 'Name',
    close: 'ClosingPrice',
    bar: ['OpeningPrice', 'HighestPrice', 'LowestPrice', 'TradeVolume'],
    // About 1 MB today.
    maxBytes: 3 * 1024 * 1024,
  },
  TPEx: {
    url: TPEX_DAILY_URL,
    code: 'SecuritiesCompanyCode',
    name: 'CompanyName',
    close: 'Close',
    bar: ['Open', 'High', 'Low', 'TradingShares'],
    // About 5.3 MB today: every OTC stock, ETF, bond ETF and warrant.
    maxBytes: 16 * 1024 * 1024,
  },
};

/**
 * The closes of those `symbols` the report lists; checks every row it
 * takes. Symbols it does not list are left out.
 *
 * @param {keyof typeof TAIWAN} source
 * @param {any} rows parsed provider JSON, checked here
 * @param {string[]} symbols
 * @returns {TwseQuote[]}
 */
function parseCloses(source, rows, symbols) {
  const field = TAIWAN[source];
  if (!Array.isArray(rows) || rows.length > 30000)
    error(`${source} 行情資料格式無效`);
  const wanted = new Set(symbols),
    found = new Set();
  const quotes = [];
  for (const row of rows) {
    const code = row?.[field.code];
    if (!wanted.has(code)) continue;
    if (found.has(code)) error(`${source} 行情代號重複`);
    found.add(code);
    if (typeof row.Date !== 'string' || !/^\d{7}$/.test(row.Date))
      error(`${source} 交易日期格式無效`);
    const year = String(Number(row.Date.slice(0, 3)) + 1911);
    const tradeDate = `${year}-${row.Date.slice(3, 5)}-${row.Date.slice(5)}`;
    if (
      Number.isNaN(Date.parse(`${tradeDate}T00:00:00Z`)) ||
      new Date(`${tradeDate}T00:00:00Z`).toISOString().slice(0, 10) !==
        tradeDate ||
      // Dates are local calendar dates: a trade date after today is invalid.
      tradeDate > today()
    )
      error(`${source} 交易日期無效`);
    const name = row[field.name];
    if (typeof name !== 'string' || !name.trim() || name.length > 100)
      error(`${source} 股票名稱無效`);
    const close = row[field.close];
    // TWSE marks a day without trades 「--」, TPEx 「 ---」.
    if (typeof close === 'string' && /^\s*(-+)?\s*$/.test(close))
      error(`${source} ${code} 沒有可用收盤價，保留上次資料`);
    let priceMinor;
    try {
      priceMinor = moneyMinor(close?.replaceAll(',', '').trim(), 'TWD');
    } catch {
      error(`${source} 收盤價格式無效`);
    }
    if (!priceMinor) error(`${source} 收盤價必須大於零`);
    const [open, high, low, volume] = field.bar.map((key) => row[key]);
    quotes.push({
      symbol: code,
      name: name.trim(),
      priceMinor,
      tradeDate,
      ...barOf(open, high, low, volume),
    });
  }
  return quotes;
}

/**
 * The closes of `symbols` from TWSE's daily report; every symbol must be
 * listed there.
 *
 * @param {any} rows parsed provider JSON, checked here
 * @param {string[]} symbols
 * @returns {TwseQuote[]}
 */
export function parseTwse(rows, symbols) {
  const quotes = parseCloses('TWSE', rows, symbols);
  if (quotes.length !== new Set(symbols).size)
    error(`TWSE 未回傳全部觀察代號，請確認為上市股票；保留上次資料`);
  return quotes;
}

/** @param {any} rows @param {string[]} symbols */
export const parseTpex = (rows, symbols) => parseCloses('TPEx', rows, symbols);

/**
 * One report's closes for `symbols`.
 *
 * @param {keyof typeof TAIWAN} source
 * @param {string[]} symbols
 * @param {typeof fetch} fetchImpl
 */
async function reportQuotes(source, symbols, fetchImpl) {
  const { url, maxBytes } = TAIWAN[source];
  const response = await fetchImpl(url, {
    signal: AbortSignal.timeout(source === 'TPEx' ? 30000 : 15000),
    headers: { Accept: 'application/json' },
  });
  if (!response.ok) error(`${source} 暫時無法使用（HTTP ${response.status}）`);
  let bytes = 0;
  /** @type {Uint8Array[]} */
  const chunks = [];
  // A response without a body throws a TypeError here, which the caller
  // reports as a failed download.
  for await (const chunk of /** @type {ReadableStream<Uint8Array>} */ (
    response.body
  )) {
    bytes += chunk.length;
    if (bytes > maxBytes) error(`${source} 回應過大`);
    chunks.push(chunk);
  }
  let rows;
  try {
    rows = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    error(`${source} 回應不是有效 JSON`);
  }
  return parseCloses(source, rows, symbols);
}

/**
 * Taiwan closes: listed symbols from TWSE, the rest from TPEx (OTC). TPEx
 * is only downloaded when TWSE lacks a symbol. A symbol neither lists is
 * reported and keeps its previous price; the others are still returned.
 *
 * @param {string[]} symbols
 * @param {typeof fetch} fetchImpl
 * @param {(message: string) => void} report
 * @returns {Promise<(TwseQuote & { source: string })[]>}
 */
async function taiwanQuotes(symbols, fetchImpl, report) {
  /** @type {(TwseQuote & { source: string })[]} */
  const quotes = [];
  /** @param {keyof typeof TAIWAN} source @param {string[]} wanted */
  const load = async (source, wanted) => {
    try {
      const found = await reportQuotes(source, wanted, fetchImpl);
      quotes.push(...found.map((quote) => ({ ...quote, source })));
    } catch (cause) {
      report(
        cause instanceof ContentError
          ? cause.message
          : `${source} 行情下載失敗，請稍後重試`
      );
      return false;
    }
    return true;
  };
  const listed = await load('TWSE', symbols);
  const rest = symbols.filter((s) => !quotes.some((q) => q.symbol === s));
  if (rest.length && (await load('TPEx', rest))) {
    const missing = rest.filter((s) => !quotes.some((q) => q.symbol === s));
    // With TWSE down its error already covers the listed symbols.
    if (missing.length && listed)
      report(
        `找不到 ${missing.join('、')} 的上市或上櫃收盤價，請確認代號；保留上次資料`
      );
  }
  return quotes;
}

/**
 * Downloads the latest closes for the workspace's watchlist and saves
 * them: Taiwan codes from TWSE, US tickers from Tiingo. A source that
 * fails keeps its symbols' previous prices; the other's are still saved.
 *
 * @param {Pick<Awaited<ReturnType<typeof createFinanceStore>>, 'snapshot' | 'saveQuotes'>} store
 * @param {string} workspace
 * @param {typeof fetch} [fetchImpl]
 * @param {{ TIINGO_API_KEY?: string }} [env] the Tiingo key (the settings
 *   page's, else the environment's)
 */
export async function syncMarkets(
  store,
  workspace,
  fetchImpl = fetch,
  env = process.env
) {
  const data = store.snapshot(workspace, today().slice(0, 7));
  if (!data.watchlist.length) throw new ContentError('請先新增台股或美股代號');
  if (data.watchlist.length > 100)
    throw new ContentError('第一版最多同步 100 檔股票');
  if (data.sync && Date.now() - Date.parse(data.sync.attemptedAt) < 30000)
    throw new ContentError('請至少間隔 30 秒再同步', 429);
  store.saveQuotes(workspace, [], '上次同步尚未完成');
  const taiwan = data.watchlist.filter((item) => !US_SYMBOL.test(item.symbol));
  const us = data.watchlist
    .filter((item) => US_SYMBOL.test(item.symbol))
    .map((item) => ({
      symbol: String(item.symbol),
      name: String(item.name ?? ''),
    }));
  /** @type {(TwseQuote & { source?: string })[]} */
  const quotes = [];
  /** @type {string[]} */
  const errors = [];
  /**
   * @param {() => Promise<(TwseQuote & { source?: string })[]>} load
   * @param {string} fallback
   */
  const collect = async (load, fallback) => {
    try {
      quotes.push(...(await load()));
    } catch (cause) {
      errors.push(cause instanceof ContentError ? cause.message : fallback);
    }
  };
  if (taiwan.length)
    quotes.push(
      ...(await taiwanQuotes(
        taiwan.map((item) => item.symbol),
        fetchImpl,
        (message) => errors.push(message)
      ))
    );
  if (us.length)
    await collect(
      async () =>
        tiingoQuotes(us, {
          key: env.TIINGO_API_KEY,
          fetchImpl,
        }),
      'Tiingo 行情下載失敗，請稍後重試'
    );
  // Refuse to replace newer successful observations with older provider data.
  const fresh = quotes.filter(
    (quote) =>
      !data.watchlist.some(
        (old) =>
          old.symbol === quote.symbol &&
          old.tradeDate &&
          quote.tradeDate < old.tradeDate
      )
  );
  if (fresh.length < quotes.length)
    errors.push(
      `${quotes.find((q) => !fresh.includes(q))?.source ?? 'TWSE'} 回傳較舊行情，保留上次資料`
    );
  const message = errors.join('；');
  store.saveQuotes(workspace, fresh, message || null);
  if (message && !fresh.length) throw new ContentError(message, 502);
  return {
    updated: fresh.length,
    provider: [
      ...(taiwan.length
        ? [
            ...new Set(
              quotes.flatMap((quote) =>
                quote.source === 'TWSE' || quote.source === 'TPEx'
                  ? [quote.source]
                  : []
              )
            ),
          ]
        : []),
      ...(us.length ? ['Tiingo'] : []),
    ].join('+'),
    kind: 'daily-close',
    ...(message ? { error: message } : {}),
  };
}
/** The earlier name: every caller now syncs both markets. */
export const syncTwse = syncMarkets;
