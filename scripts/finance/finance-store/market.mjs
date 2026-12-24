// @ts-check
import { fail } from './values.mjs';

/** @import { FinanceDeps, FinanceRow } from '../finance-types' */
/** @import { TwseQuote } from '../finance-market.mjs' */

/**
 * The watchlist (Taiwan and US symbols), saved quotes and which
 * workspaces sync.
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db' | 'fixedText'>} deps
 */
export function createFinanceMarket({ atomic, db, fixedText }) {
  /**
   * Adds a TWSE symbol to the watchlist (or reactivates it).
   *
   * @param {string} workspace
   * @param {unknown} value
   */
  const addSymbol = (workspace, value) =>
    atomic(() => {
      // Taiwan codes start with a digit, US tickers with a letter.
      if (
        typeof value !== 'string' ||
        !/^(?:[0-9][A-Z0-9]{3,5}|[A-Z][A-Z0-9.-]{0,9})$/.test(value)
      )
        fail('請輸入台股代號（例如 2330、00400A）或美股代號（例如 VT、BRK.B）');
      if (
        !db
          .prepare(
            'SELECT 1 FROM watchlist WHERE workspace=? AND symbol=? AND active=1'
          )
          .get(workspace, value) &&
        // count(*) always returns one row.
        /** @type {FinanceRow} */ (
          db
            .prepare(
              'SELECT count(*) AS count FROM watchlist WHERE workspace=? AND active=1'
            )
            .get(workspace)
        ).count >= 100
      )
        fail('第一版觀察清單最多 100 檔');
      db.prepare(
        'INSERT INTO watchlist(workspace,symbol) VALUES(?,?) ON CONFLICT(workspace,symbol) DO UPDATE SET active=1'
      ).run(workspace, value);
    });
  /**
   * Saves fetched closes (and their price history) and records the sync
   * attempt; with `error` it counts as failed, but closes that did arrive
   * (from a source that worked) are still saved.
   *
   * @param {string} workspace
   * @param {(TwseQuote & { source?: string })[]} quotes
   * @param {string | null} [error]
   */
  function saveQuotes(workspace, quotes, error = null) {
    atomic(() => {
      const now = new Date().toISOString();
      for (const quote of quotes)
        db.prepare(
          'UPDATE watchlist SET name=?,priceMinor=?,tradeDate=?,fetchedAt=? WHERE workspace=? AND symbol=?'
        ).run(
          quote.name,
          quote.priceMinor,
          quote.tradeDate,
          now,
          workspace,
          quote.symbol
        );
      // Each close also joins the price history (month-end net worth).
      for (const quote of quotes)
        db.prepare(
          'INSERT INTO prices(workspace,symbol,date,price,source,open,high,low,volume) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source,open=excluded.open,high=excluded.high,low=excluded.low,volume=excluded.volume'
        ).run(
          workspace,
          quote.symbol,
          quote.tradeDate,
          fixedText(BigInt(quote.priceMinor), 2),
          quote.source ?? 'TWSE',
          quote.open ?? '',
          quote.high ?? '',
          quote.low ?? '',
          quote.volume ?? ''
        );
      db.prepare(
        `INSERT INTO market_sync VALUES(?,?,?,?) ON CONFLICT(workspace) DO UPDATE SET attemptedAt=excluded.attemptedAt,error=excluded.error,succeededAt=COALESCE(excluded.succeededAt,market_sync.succeededAt)`
      ).run(workspace, now, error, error ? null : now);
    });
  }
  /** Workspaces with an active watchlist and when they last synced. */
  const syncCandidates = () =>
    atomic(
      () =>
        db
          .prepare(
            // Watched or traded symbols; `demo` marks generated prices
            // (理財示範), which a real quote would break.
            "SELECT w.workspace, s.succeededAt, s.attemptedAt, EXISTS(SELECT 1 FROM prices p WHERE p.workspace=w.workspace AND p.source='示範') AS demo FROM (SELECT workspace FROM watchlist WHERE active=1 UNION SELECT workspace FROM trades) w LEFT JOIN market_sync s ON s.workspace=w.workspace"
          )
          .all(),
      false
    );
  /**
   * For each traded symbol, the months of daily closes still to fetch:
   * from its first trade (at most `years` back) to `on`'s month. A month
   * counts as fetched once any history close is saved in it.
   *
   * @param {string} workspace
   * @param {string} on `YYYY-MM-DD`
   * @param {number} [years]
   */
  const historyNeeds = (workspace, on, years = 5) =>
    atomic(() => {
      const [y, m] = on.split('-').map(Number);
      const floor = `${y - years}-${String(m).padStart(2, '0')}`;
      const done = db.prepare(
        `SELECT DISTINCT substr(date,1,7) AS month FROM prices WHERE workspace=? AND symbol=? AND source LIKE '%歷史'`
      );
      return /** @type {FinanceRow[]} */ (
        db
          .prepare(
            'SELECT t.symbol, a.currency, MIN(t.date) AS first FROM trades t JOIN accounts a ON a.workspace=t.workspace AND a.id=t.accountId WHERE t.workspace=? GROUP BY t.symbol, a.currency ORDER BY t.symbol'
          )
          .all(workspace)
      ).map((row) => {
        const fetched = new Set(
          /** @type {FinanceRow[]} */ (done.all(workspace, row.symbol)).map(
            (item) => item.month
          )
        );
        const months = [];
        let month =
          row.first.slice(0, 7) < floor ? floor : row.first.slice(0, 7);
        while (month <= on.slice(0, 7)) {
          if (!fetched.has(month)) months.push(month);
          const [yy, mm] = month.split('-').map(Number);
          month =
            mm === 12
              ? `${yy + 1}-01`
              : `${yy}-${String(mm + 1).padStart(2, '0')}`;
        }
        return {
          symbol: String(row.symbol),
          currency: String(row.currency),
          months,
        };
      });
    }, false);
  /**
   * Saves past closes; a close already stored for that day (from the
   * daily sync or entered by hand) is kept, but gains the day's open,
   * high, low and volume if it had none.
   *
   * @param {string} workspace
   * @param {({ symbol: string, date: string, price: string, source: string } & Partial<import('../finance-market.mjs').Bar>)[]} rows
   */
  const savePrices = (workspace, rows) =>
    atomic(() => {
      const insert = db.prepare(
        "INSERT INTO prices(workspace,symbol,date,price,source,open,high,low,volume) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET open=excluded.open,high=excluded.high,low=excluded.low,volume=excluded.volume WHERE prices.open='' AND excluded.open<>''"
      );
      const exists = db.prepare(
        'SELECT 1 FROM prices WHERE workspace=? AND symbol=? AND date=?'
      );
      let saved = 0;
      // Counts new closes only; a filled-in open/high/low is not one.
      for (const row of rows) {
        if (!exists.get(workspace, row.symbol, row.date)) saved++;
        insert.run(
          workspace,
          row.symbol,
          row.date,
          row.price,
          row.source,
          row.open ?? '',
          row.high ?? '',
          row.low ?? '',
          row.volume ?? ''
        );
      }
      return saved;
    });
  return { addSymbol, saveQuotes, syncCandidates, historyNeeds, savePrices };
}
