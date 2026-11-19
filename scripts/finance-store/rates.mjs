// @ts-check
import { CURRENCIES } from '../finance-currencies.mjs';
import { currency, date, fail, text, today } from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/** Public daily rates (no key); terms ask for attribution in the UI. */
export const RATE_SOURCE =
  // Tests point this at a local server.
  process.env.FINANCE_RATE_SOURCE || 'https://open.er-api.com/v6/latest/';

/**
 * Base currency and exchange rates (manual and fetched).
 *
 * @param {Pick<FinanceDeps, 'atomic' | 'db'>} deps
 */
export function createFinanceRates({ atomic, db }) {
  // ---- Currencies: base currency and exchange rates ----
  /**
   * The workspace's base currency (TWD until one is set).
   *
   * @param {string} workspace
   * @returns {string}
   */
  const baseOf = (workspace) =>
    db
      .prepare('SELECT baseCurrency FROM settings WHERE workspace=?')
      .get(workspace)?.baseCurrency ?? 'TWD';
  /**
   * @param {string} workspace
   * @param {unknown} value checked here
   */
  function setBaseCurrency(workspace, value) {
    const unit = currency(value);
    return atomic(() => {
      db.prepare(
        'INSERT INTO settings(workspace,baseCurrency) VALUES(?,?) ON CONFLICT(workspace) DO UPDATE SET baseCurrency=excluded.baseCurrency'
      ).run(workspace, unit);
      return { baseCurrency: unit };
    });
  }
  /** @param {unknown} value */
  const rateText = (value) => {
    const textValue = String(value ?? '').trim();
    if (!/^\d{1,9}(\.\d{1,8})?$/.test(textValue) || !(Number(textValue) > 0))
      fail('匯率請輸入大於零的數字（最多 8 位小數）');
    return textValue;
  };
  /**
   * 1 unit of `currency` = `rate` units of the base currency, on a day.
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   */
  function setRate(workspace, payload) {
    const unit = currency(payload.currency);
    const day = date(payload.date ?? today());
    const rate = rateText(payload.rate);
    return atomic(() => {
      const base = baseOf(workspace);
      if (unit === base) fail('主幣別不需要匯率');
      db.prepare(
        'INSERT INTO rates(workspace,base,currency,date,rate,source) VALUES(?,?,?,?,?,?) ON CONFLICT(workspace,base,currency,date) DO UPDATE SET rate=excluded.rate,source=excluded.source'
      ).run(
        workspace,
        base,
        unit,
        day,
        rate,
        text(payload.source ?? '手動', 200, '來源')
      );
      return { base, currency: unit, date: day, rate };
    });
  }
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload `currency` and `date`
   */
  function deleteRate(workspace, payload) {
    return atomic(() => {
      db.prepare(
        'DELETE FROM rates WHERE workspace=? AND base=? AND currency=? AND date=?'
      ).run(
        workspace,
        baseOf(workspace),
        currency(payload.currency),
        date(payload.date)
      );
      return { ok: true };
    });
  }
  /**
   * The latest rate on or before `on` for each currency (base = 1).
   *
   * @param {string} workspace
   * @param {string} [on]
   */
  function ratesOn(workspace, on = today()) {
    const base = baseOf(workspace);
    /** @type {Record<string, FinanceRow>} */
    const latest = { [base]: { rate: '1', date: '', source: '' } };
    for (const row of db
      .prepare(
        'SELECT r.* FROM rates r WHERE r.workspace=? AND r.base=? AND r.date<=? AND r.date=(SELECT MAX(date) FROM rates WHERE workspace=r.workspace AND base=r.base AND currency=r.currency AND date<=?)'
      )
      .all(workspace, base, on, on))
      if (row.currency !== base) latest[row.currency] = row;
    return latest;
  }
  /**
   * Minor units of `unit` → minor units of the base currency (rounded);
   * null without a rate.
   *
   * @param {number} minor
   * @param {string} unit
   * @param {string} base
   * @param {Record<string, FinanceRow>} rates from `ratesOn`
   * @returns {number | null}
   */
  const convert = (minor, unit, base, rates) => {
    if (unit === base) return minor;
    const rate = rates[unit];
    if (!rate) return null;
    const value =
      (minor / 10 ** CURRENCIES[unit]) *
      Number(rate.rate) *
      10 ** CURRENCIES[base];
    return Math.round(value);
  };
  /**
   * Saves today's rates for the given currencies from a public source.
   *
   * @param {string} workspace
   * @param {{ fetchImpl?: typeof fetch, currencies?: string[] }} [options]
   */
  async function fetchRates(
    workspace,
    { fetchImpl = fetch, currencies: wanted } = {}
  ) {
    const base = atomic(() => baseOf(workspace), false);
    const list = (wanted ?? []).filter(
      (code) => code !== base && Object.hasOwn(CURRENCIES, code)
    );
    if (!list.length) return { saved: 0 };
    /** @type {any} provider JSON, checked below */
    let data;
    try {
      const response = await fetchImpl(`${RATE_SOURCE}${base}`, {
        signal: AbortSignal.timeout(10_000),
      });
      data = await response.json();
      if (!response.ok || data?.result !== 'success' || data.base_code !== base)
        throw new Error('bad response');
    } catch {
      fail('無法取得匯率，請稍後再試或手動輸入', 502);
    }
    const day = today();
    /** @type {string[]} */
    const saved = [];
    atomic(() => {
      for (const code of list) {
        const perBase = Number(data.rates?.[code]);
        if (!(perBase > 0)) continue;
        // The source gives units of `code` per base unit; store the inverse.
        const rate = (1 / perBase)
          .toFixed(8)
          .replace(/0+$/, '')
          .replace(/\.$/, '');
        db.prepare(
          'INSERT INTO rates(workspace,base,currency,date,rate,source) VALUES(?,?,?,?,?,?) ON CONFLICT(workspace,base,currency,date) DO UPDATE SET rate=excluded.rate,source=excluded.source'
        ).run(workspace, base, code, day, rate, 'ExchangeRate-API');
        saved.push(code);
      }
    });
    return { saved: saved.length, currencies: saved };
  }
  /** @param {string} workspace */
  function rateList(workspace) {
    return {
      baseCurrency: baseOf(workspace),
      rates: db
        .prepare(
          'SELECT * FROM rates WHERE workspace=? AND base=? ORDER BY currency,date DESC'
        )
        .all(workspace, baseOf(workspace)),
    };
  }
  return {
    baseOf,
    setBaseCurrency,
    setRate,
    deleteRate,
    ratesOn,
    convert,
    fetchRates,
    rateList,
  };
}
