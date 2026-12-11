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
          'INSERT INTO prices(workspace,symbol,date,price,source) VALUES(?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source'
        ).run(
          workspace,
          quote.symbol,
          quote.tradeDate,
          fixedText(BigInt(quote.priceMinor), 2),
          quote.source ?? 'TWSE'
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
            'SELECT w.workspace, s.succeededAt, s.attemptedAt FROM (SELECT DISTINCT workspace FROM watchlist WHERE active=1) w LEFT JOIN market_sync s ON s.workspace=w.workspace'
          )
          .all(),
      false
    );
  return { addSymbol, saveQuotes, syncCandidates };
}
