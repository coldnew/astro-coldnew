// @ts-check
import { randomUUID } from 'node:crypto';
import { CURRENCIES } from '../finance-currencies.mjs';
import {
  date,
  digest,
  fail,
  moneyMinor,
  safe,
  text,
  today,
  uuid,
} from './values.mjs';

/** @import { FinanceDeps, FinancePayload, FinanceRow } from '../finance-types' */

/**
 * The cash side of a trade: `amount` is signed (negative for a buy).
 *
 * @typedef {object} FinanceTradeCash
 * @property {string} id the new transaction's id
 * @property {string} accountId
 * @property {string} date `YYYY-MM-DD`
 * @property {string} payee
 * @property {string} memo
 * @property {number} amount
 */
/**
 * A running position while trades are replayed (quantity with 6 decimals).
 *
 * @typedef {object} FinancePosition
 * @property {string} accountId
 * @property {string} symbol
 * @property {string} name
 * @property {string} currency
 * @property {bigint} quantity
 * @property {number} cost
 * @property {number} realized
 * @property {number} dividends
 * @property {string | null} lastPrice
 * @property {string} lastDate
 * @property {{ date: string, ratio: bigint }[]} splits ratio with 6 decimals
 */
/**
 * A holding valued on a date (money in minor units of `currency`).
 *
 * @typedef {object} FinanceHolding
 * @property {string} accountId
 * @property {string} symbol
 * @property {string} name
 * @property {string} currency
 * @property {string} quantity decimal string
 * @property {number} cost
 * @property {string} average decimal string
 * @property {string | null} price decimal string, null without any price
 * @property {string} priceDate
 * @property {string} priceSource
 * @property {number} value
 * @property {number} unrealized
 * @property {number} realized
 * @property {number} dividends
 */

/**
 * Investments: trades, prices and holdings at average cost.
 *
 * @param {Pick<FinanceDeps, 'account' | 'atomic' | 'db' | 'insertTransaction'>} deps
 */
export function createFinanceInvestments({
  account,
  atomic,
  db,
  insertTransaction,
}) {
  // ---- Investments: trades, prices and holdings (average cost) ----
  /**
   * The trade that owns a transaction, if any.
   *
   * @param {string} transactionId
   * @returns {FinanceRow | undefined}
   */
  const tradeOf = (transactionId) =>
    db.prepare('SELECT * FROM trades WHERE transactionId=?').get(transactionId);
  /**
   * "12.5" → 12500000n (fixed point with `places` decimals).
   *
   * @param {unknown} value request input or a stored decimal string
   * @param {number} places
   * @param {string} name
   * @returns {bigint}
   */
  const fixed = (value, places, name) => {
    const textValue = String(value ?? '').trim();
    if (!new RegExp(`^\\d{1,12}(\\.\\d{1,${places}})?$`).test(textValue))
      fail(`${name}格式無效（最多 ${places} 位小數）`);
    const [whole, part = ''] = textValue.split('.');
    return (
      BigInt(whole) * 10n ** BigInt(places) + BigInt(part.padEnd(places, '0'))
    );
  };
  /**
   * 12500000n → "12.5" (the fixed point value with `places` decimals).
   *
   * @param {bigint} value
   * @param {number} places
   * @returns {string}
   */
  const fixedText = (value, places) => {
    const text = value.toString().padStart(places + 1, '0');
    const whole = text.slice(0, -places);
    const part = text.slice(-places).replace(/0+$/, '');
    return part ? `${whole}.${part}` : whole;
  };
  /**
   * quantity × price in minor units of the account currency (half up).
   *
   * @param {bigint} quantity 6 decimals
   * @param {bigint} price 8 decimals
   * @param {string} unit currency code
   * @returns {number}
   */
  const tradeValue = (quantity, price, unit) => {
    const scale = 10n ** BigInt(CURRENCIES[unit]);
    const raw = quantity * price * scale; // 6 + 8 decimals
    const denominator = 10n ** 14n;
    return Number((raw + denominator / 2n) / denominator);
  };
  /**
   * @param {unknown} value request input, checked here
   * @returns {string}
   */
  const symbolText = (value) => {
    const textValue = String(value ?? '')
      .trim()
      .toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9.-]{0,19}$/.test(textValue)) fail('代號格式無效');
    return textValue;
  };
  /**
   * The cash side of a buy or sell, as a `trade` transaction.
   *
   * @param {string} workspace
   * @param {FinanceTradeCash} cash
   * @returns {void}
   */
  function insertTrade(
    workspace,
    { id, accountId, date: day, payee, memo, amount }
  ) {
    const value = {
      id,
      kind: 'trade',
      date: day,
      payee,
      category: '',
      memo,
      pageId: '',
      accountId,
      toAccountId: null,
      amount: Math.abs(amount),
      direction: Math.sign(amount),
    };
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO transactions(id,workspace,kind,date,payee,category,memo,pageId,requestHash,createdAt,status,tags,updatedAt) VALUES(?,?,'trade',?,?,'',?,'',?,?,'uncleared','',?)"
    ).run(id, workspace, day, payee, memo, digest(value), now, now);
    db.prepare('INSERT INTO postings VALUES(?,?,?)').run(id, accountId, amount);
  }
  /**
   * Holdings per account and symbol from its trades, in order: average
   * cost, realized gain, dividends; valued at the latest price on or
   * before `on` (prices, the TWSE watchlist, or the last trade).
   *
   * @param {string} workspace
   * @param {string} on `YYYY-MM-DD`
   * @param {string} [accountId] all accounts when empty
   * @returns {FinanceHolding[]}
   */
  function holdingsAt(workspace, on, accountId) {
    const accounts = new Map(
      db
        .prepare('SELECT * FROM accounts WHERE workspace=?')
        .all(workspace)
        .map((row) => [row.id, row])
    );
    const rows = db
      .prepare(
        `SELECT * FROM trades WHERE workspace=? AND date<=?${accountId ? ' AND accountId=?' : ''} ORDER BY date,createdAt`
      )
      .all(...[workspace, on, ...(accountId ? [accountId] : [])]);
    /** @type {Map<string, FinancePosition>} */
    const positions = new Map();
    for (const row of rows) {
      const key = `${row.accountId}\n${row.symbol}`;
      /** @type {FinancePosition} */
      const position = positions.get(key) ?? {
        accountId: row.accountId,
        symbol: row.symbol,
        name: '',
        currency: accounts.get(row.accountId)?.currency ?? 'TWD',
        quantity: 0n,
        cost: 0,
        realized: 0,
        dividends: 0,
        lastPrice: null,
        lastDate: '',
        splits: [],
      };
      if (row.name) position.name = row.name;
      const quantity = fixed(row.quantity, 6, '數量');
      if (row.kind === 'buy') {
        position.quantity += quantity;
        position.cost = safe(position.cost + row.amount + row.fee);
      } else if (row.kind === 'sell') {
        const share =
          position.quantity > 0n
            ? Number((BigInt(position.cost) * quantity) / position.quantity)
            : 0;
        position.realized = safe(
          position.realized + row.amount - row.fee - share
        );
        position.cost = safe(position.cost - share);
        position.quantity -= quantity;
      } else if (row.kind === 'split') {
        position.quantity = (position.quantity * quantity) / 1_000_000n;
        position.splits.push({ date: row.date, ratio: quantity });
      } else position.dividends = safe(position.dividends + row.amount);
      if (['buy', 'sell'].includes(row.kind)) {
        position.lastPrice = row.price;
        position.lastDate = row.date;
      }
      positions.set(key, position);
    }
    const priceRow = db.prepare(
      'SELECT * FROM prices WHERE workspace=? AND symbol=? AND date<=? ORDER BY date DESC LIMIT 1'
    );
    const quote = db.prepare(
      'SELECT * FROM watchlist WHERE workspace=? AND symbol=? AND priceMinor IS NOT NULL AND tradeDate<=?'
    );
    return [...positions.values()].map((position) => {
      let price = position.lastPrice;
      let priceDate = position.lastDate;
      let source = '交易';
      const saved = priceRow.get(workspace, position.symbol, on);
      if (saved && saved.date >= priceDate) {
        price = saved.price;
        priceDate = saved.date;
        source = saved.source;
      }
      const twse =
        position.currency === 'TWD'
          ? quote.get(workspace, position.symbol, on)
          : null;
      if (twse && twse.tradeDate >= priceDate) {
        price = fixedText(BigInt(twse.priceMinor), 2);
        priceDate = twse.tradeDate;
        source = 'TWSE';
      }
      // A price from before a split is per old share.
      for (const split of position.splits)
        if (price !== null && split.date > priceDate)
          price = fixedText(
            (fixed(price, 8, '價格') * 1_000_000n) / split.ratio,
            8
          );
      const value =
        price === null
          ? 0
          : tradeValue(
              position.quantity,
              fixed(price, 8, '價格'),
              position.currency
            );
      return {
        accountId: position.accountId,
        symbol: position.symbol,
        name: position.name,
        currency: position.currency,
        quantity: fixedText(position.quantity, 6),
        cost: position.cost,
        average:
          position.quantity > 0n
            ? fixedText(
                (BigInt(position.cost) * 10n ** 14n) /
                  position.quantity /
                  10n ** BigInt(CURRENCIES[position.currency]),
                8
              )
            : '0',
        price,
        priceDate,
        priceSource: source,
        value,
        unrealized: safe(value - position.cost),
        realized: position.realized,
        dividends: position.dividends,
      };
    });
  }
  /**
   * Records a buy, sell, dividend or split (with its cash transaction).
   *
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {FinanceRow | undefined} the trade row
   */
  function createTrade(workspace, payload) {
    return atomic(() => {
      const id = uuid(payload.id);
      if (db.prepare('SELECT 1 FROM trades WHERE id=?').get(id))
        return db.prepare('SELECT * FROM trades WHERE id=?').get(id);
      const target = account(
        workspace,
        text(payload.accountId ?? '', 80, '帳戶')
      );
      const kind = ['buy', 'sell', 'dividend', 'split'].includes(payload.kind)
        ? payload.kind
        : fail('投資類型無效');
      const symbol = symbolText(payload.symbol);
      const day = date(payload.date);
      const name = text(payload.name ?? '', 100, '名稱');
      const memo = text(payload.memo ?? '', 2000, '說明');
      let quantity = '0';
      let price = '0';
      let amount = 0;
      let fee = 0;
      let transactionId = '';
      if (kind === 'buy' || kind === 'sell') {
        const q = fixed(payload.quantity, 6, '數量');
        const p = fixed(payload.price, 8, '價格');
        if (q <= 0n || p <= 0n) fail('數量與價格必須大於零');
        quantity = fixedText(q, 6);
        price = fixedText(p, 8);
        amount = tradeValue(q, p, target.currency);
        fee = payload.fee
          ? moneyMinor(String(payload.fee), target.currency)
          : 0;
        if (kind === 'sell') {
          const held = holdingsAt(workspace, day, target.id).find(
            (item) => item.symbol === symbol
          );
          if (!held || fixed(held.quantity, 6, '數量') < q)
            fail('賣出數量超過持有數量');
        }
        transactionId = randomUUID();
        insertTrade(workspace, {
          id: transactionId,
          accountId: target.id,
          date: day,
          payee: name ? `${symbol} ${name}` : symbol,
          memo: `${kind === 'buy' ? '買入' : '賣出'} ${quantity} @ ${price}${memo ? ` · ${memo}` : ''}`,
          amount: kind === 'buy' ? -(amount + fee) : amount - fee,
        });
      } else if (kind === 'dividend') {
        amount = moneyMinor(String(payload.amount ?? ''), target.currency);
        if (amount <= 0) fail('股利金額必須大於零');
        const tx = insertTransaction(workspace, {
          id: randomUUID(),
          kind: 'income',
          accountId: target.id,
          amount: String(payload.amount),
          date: day,
          payee: name ? `${symbol} ${name}` : symbol,
          category: text(payload.category ?? '', 161, '分類') || '投資/股利',
          memo,
        });
        transactionId = tx.id;
      } else {
        const ratio = fixed(payload.quantity, 6, '拆股比例');
        if (ratio <= 0n) fail('拆股比例必須大於零');
        quantity = fixedText(ratio, 6);
      }
      db.prepare(
        'INSERT INTO trades(id,workspace,accountId,symbol,name,date,kind,quantity,price,amount,fee,transactionId,memo,createdAt) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)'
      ).run(
        id,
        workspace,
        target.id,
        symbol,
        name,
        day,
        kind,
        quantity,
        price,
        amount,
        fee,
        transactionId,
        memo,
        new Date().toISOString()
      );
      return db.prepare('SELECT * FROM trades WHERE id=?').get(id);
    });
  }
  /**
   * Removes a trade with the cash transaction it made.
   *
   * @param {string} workspace
   * @param {string} id
   * @returns {{ id: string }}
   */
  function deleteTrade(workspace, id) {
    return atomic(() => {
      const row =
        db
          .prepare('SELECT * FROM trades WHERE workspace=? AND id=?')
          .get(workspace, uuid(id)) || fail('找不到這筆投資紀錄', 404);
      db.prepare('DELETE FROM trades WHERE id=?').run(row.id);
      if (row.transactionId) {
        db.prepare('DELETE FROM receipts WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM splits WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM postings WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM schedule_posts WHERE transactionId=?').run(
          row.transactionId
        );
        db.prepare('DELETE FROM transactions WHERE id=?').run(
          row.transactionId
        );
      }
      return { id: row.id };
    });
  }
  /**
   * @param {string} workspace
   * @param {FinancePayload} payload
   * @returns {{ symbol: string, date: string, price: string }}
   */
  function setPrice(workspace, payload) {
    const symbol = symbolText(payload.symbol);
    const day = date(payload.date ?? today());
    const price = fixedText(fixed(payload.price, 8, '價格'), 8);
    if (Number(price) <= 0) fail('價格必須大於零');
    // The day's open, high and low and volume are optional.
    const [open, high, low] = ['open', 'high', 'low'].map((key) => {
      if (payload[key] === undefined || payload[key] === '') return '';
      const value = fixedText(fixed(payload[key], 8, '價格'), 8);
      return Number(value) > 0 ? value : fail('價格必須大於零');
    });
    const volume =
      payload.volume === undefined || payload.volume === ''
        ? ''
        : /^\d{1,15}$/.test(String(payload.volume))
          ? String(payload.volume)
          : fail('成交量必須是整數');
    return atomic(() => {
      db.prepare(
        'INSERT INTO prices(workspace,symbol,date,price,source,open,high,low,volume) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT(workspace,symbol,date) DO UPDATE SET price=excluded.price,source=excluded.source,open=excluded.open,high=excluded.high,low=excluded.low,volume=excluded.volume'
      ).run(
        workspace,
        symbol,
        day,
        price,
        text(payload.source ?? '手動', 200, '來源'),
        open,
        high,
        low,
        volume
      );
      return { symbol, date: day, price };
    });
  }
  /**
   * The portfolio at the end of each of the last `months` months (the last
   * point is `on`): market value, cost of what is held, and realized gains
   * plus dividends so far, per currency.
   *
   * @param {string} workspace
   * @param {unknown} months 1–120
   * @param {string} [accountId] all accounts when empty
   * @param {string} [on] `YYYY-MM-DD`
   * @param {string} [range] one of `1w` `1m` `3m` `6m` `1y` `2y` `5y`: daily, weekly or monthly
   *   points over that span instead of `months` month ends; with an
   *   account, each point also has the account's cash on that day
   */
  function performance(
    workspace,
    months,
    accountId = '',
    on = today(),
    range = ''
  ) {
    const owner = accountId ? account(workspace, accountId) : null;
    const [y, m, d] = on.split('-').map(Number);
    /** @param {number} days */
    const back = (days) =>
      new Date(Date.UTC(y, m - 1, d - days)).toISOString().slice(0, 10);
    /** @param {number} count */
    const monthEnds = (count) => {
      const list = [];
      for (let ago = count - 1; ago >= 1; ago--)
        list.push(new Date(Date.UTC(y, m - ago, 0)).toISOString().slice(0, 10));
      return list;
    };
    const spans = /** @type {Record<string, () => string[]>} */ ({
      '1w': () => [7, 6, 5, 4, 3, 2, 1].map(back),
      '1m': () => Array.from({ length: 30 }, (_, i) => back(30 - i)),
      '3m': () => Array.from({ length: 13 }, (_, i) => back((13 - i) * 7)),
      '6m': () => Array.from({ length: 26 }, (_, i) => back((26 - i) * 7)),
      '1y': () => Array.from({ length: 52 }, (_, i) => back((52 - i) * 7)),
      '2y': () => monthEnds(25),
      '5y': () => monthEnds(61),
    });
    if (range && !Object.hasOwn(spans, range))
      fail('期間只能是 1w、1m、3m、6m、1y、2y 或 5y');
    const count = Math.min(Math.max(Math.trunc(Number(months)) || 12, 1), 120);
    const dates = [...(range ? spans[range]() : monthEnds(count)), on];
    const cashAt = owner
      ? db.prepare(
          'SELECT COALESCE(SUM(p.amount),0) AS total FROM postings p JOIN transactions t ON t.id=p.transactionId WHERE p.accountId=? AND t.deleted=0 AND t.date<=?'
        )
      : null;
    return {
      points: dates.map((date) => {
        /** @type {Map<string, { currency: string, value: number, cost: number, income: number }>} */
        const sums = new Map();
        for (const holding of holdingsAt(workspace, date, accountId)) {
          const sum = sums.get(holding.currency) ?? {
            currency: holding.currency,
            value: 0,
            cost: 0,
            income: 0,
          };
          sum.value += holding.value;
          sum.cost += holding.cost;
          sum.income += holding.realized + holding.dividends;
          sums.set(holding.currency, sum);
        }
        return {
          date,
          currencies: [...sums.values()].sort((a, b) =>
            a.currency.localeCompare(b.currency)
          ),
          ...(owner && cashAt
            ? {
                cash: safe(
                  owner.opening +
                    /** @type {FinanceRow} */ (cashAt.get(owner.id, date)).total
                ),
              }
            : {}),
        };
      }),
    };
  }
  /**
   * The latest `limit` stored closes of each symbol, oldest first: for
   * the small price line and the daily change of each holding.
   *
   * @param {string} workspace
   * @param {unknown} symbols
   * @param {unknown} [limit] 2–2000, default 30
   * @param {string} [from] `YYYY-MM-DD`: only closes on or after it
   * @returns {Record<string, { date: string, price: string, open: string, high: string, low: string, volume: string }[]>}
   */
  function priceHistory(workspace, symbols, limit = 30, from = '') {
    const list = String(symbols ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
    if (list.length > 100) fail('一次最多 100 個代號');
    const count = Math.min(Math.max(Math.trunc(Number(limit)) || 30, 2), 2000);
    const since = from ? date(from) : '';
    const query = db.prepare(
      'SELECT date,price,open,high,low,volume FROM prices WHERE workspace=? AND symbol=? AND date>=? ORDER BY date DESC LIMIT ?'
    );
    return Object.fromEntries(
      list.map((symbol) => [
        symbol,
        /** @type {{ date: string, price: string, open: string, high: string, low: string, volume: string }[]} */ (
          query.all(workspace, symbol, since, count)
        ).reverse(),
      ])
    );
  }

  /**
   * @param {string} workspace
   * @param {string} [accountId] all accounts when empty
   * @returns {{ holdings: FinanceHolding[], trades: FinanceRow[] }}
   */
  function investments(workspace, accountId) {
    if (accountId) account(workspace, accountId);
    return {
      holdings: holdingsAt(workspace, '9999-12-31', accountId),
      trades: db
        .prepare(
          `SELECT * FROM trades WHERE workspace=?${accountId ? ' AND accountId=?' : ''} ORDER BY date DESC,createdAt DESC LIMIT 500`
        )
        .all(...[workspace, ...(accountId ? [accountId] : [])]),
    };
  }
  return {
    tradeOf,
    fixedText,
    holdingsAt,
    createTrade,
    deleteTrade,
    setPrice,
    investments,
    performance,
    priceHistory,
  };
}
