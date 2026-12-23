import type { Range } from './investment-account';

/** A stored close with the day's bar ('' where the provider had none). */
export type PriceRow = {
  date: string;
  price: string;
  open: string;
  high: string;
  low: string;
  volume: string;
};
export type Candle = {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
};

const DAYS: Record<Range, number> = {
  '1w': 7,
  '1m': 31,
  '3m': 92,
  '6m': 183,
  '1y': 365,
  '2y': 730,
  '5y': 1826,
};

/** `YYYY-MM-DD` `days` before `today`. */
const before = (today: string, days: number) => {
  const date = new Date(`${today}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
};

/** The first day a range shows. */
export const rangeStart = (range: Range, today: string) =>
  before(today, DAYS[range]);

/** Daily candles up to six months, weekly to two years, monthly beyond. */
export const candleUnit = (range: Range) =>
  range === '5y' ? 'month' : range === '1y' || range === '2y' ? 'week' : 'day';

/** The Monday of `date`'s week, or the first of its month. */
const periodOf = (date: string, unit: 'day' | 'week' | 'month') => {
  if (unit === 'day') return date;
  if (unit === 'month') return date.slice(0, 7);
  const day = new Date(`${date}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
};

/**
 * Candles from closes. A missing open is the previous close (or the
 * close); a missing high or low is the larger or smaller of open and close.
 */
export function candles(rows: PriceRow[], unit: 'day' | 'week' | 'month') {
  const list: Candle[] = [];
  let previous = 0;
  for (const row of rows) {
    const close = Number(row.price);
    const open = Number(row.open) || previous || close;
    const high = Math.max(Number(row.high) || 0, open, close);
    const low = Math.min(
      Number(row.low) || Number.POSITIVE_INFINITY,
      open,
      close
    );
    previous = close;
    const key = periodOf(row.date, unit);
    const last = list.at(-1);
    if (last && periodOf(last.date, unit) === key) {
      last.high = Math.max(last.high, high);
      last.low = Math.min(last.low, low);
      last.close = close;
    } else list.push({ date: row.date, open, high, low, close });
  }
  return list;
}

/**
 * The latest day (open, high, low, close, volume), its change from the day
 * before, the average volume of the last 60 days with one, and the 52-week
 * high and low (from the year before the latest day).
 */
export function dayFigures(rows: PriceRow[]) {
  const last = rows.at(-1);
  if (!last) return null;
  const close = Number(last.price);
  const before = rows.at(-2);
  const change = before ? close - Number(before.price) : null;
  const year = rows.filter(
    (row) =>
      row.date > `${Number(last.date.slice(0, 4)) - 1}${last.date.slice(4)}`
  );
  const volumes = rows
    .map((row) => Number(row.volume))
    .filter((value) => value > 0)
    .slice(-60);
  return {
    date: last.date,
    open: Number(last.open) || null,
    high: Number(last.high) || null,
    low: Number(last.low) || null,
    close,
    volume: Number(last.volume) || null,
    change,
    ratio:
      change !== null && before && Number(before.price)
        ? change / Number(before.price)
        : null,
    averageVolume: volumes.length
      ? Math.round(
          volumes.reduce((sum, value) => sum + value, 0) / volumes.length
        )
      : null,
    high52: Math.max(
      ...year.map((row) => Number(row.high) || Number(row.price))
    ),
    low52: Math.min(...year.map((row) => Number(row.low) || Number(row.price))),
  };
}

/** A dated cash flow: negative paid in, positive received (or held). */
export type Flow = { date: string; amount: number };

/**
 * The annual rate that brings the flows' present value to zero (XIRR), by
 * bisection between −99% and +10,000%; null without both money in and
 * out, or within one day.
 */
export function xirr(flows: Flow[]) {
  const list = flows
    .filter((flow) => flow.amount)
    .sort((a, b) => a.date.localeCompare(b.date));
  if (!list.some((f) => f.amount < 0) || !list.some((f) => f.amount > 0))
    return null;
  const start = Date.parse(`${list[0].date}T00:00:00Z`);
  const years = list.map(
    (f) => (Date.parse(`${f.date}T00:00:00Z`) - start) / (365 * 86400_000)
  );
  if (years.at(-1) === 0) return null;
  const value = (rate: number) =>
    list.reduce((sum, f, i) => sum + f.amount / (1 + rate) ** years[i], 0);
  let low = -0.99;
  let high = 100;
  if (Math.sign(value(low)) === Math.sign(value(high))) return null;
  for (let i = 0; i < 200; i++) {
    const middle = (low + high) / 2;
    if (Math.sign(value(middle)) === Math.sign(value(low))) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/**
 * A holding's flows for XIRR from its trades (amounts and fees in minor
 * units) and its value today.
 */
export function holdingFlows(
  trades: { date: string; kind: string; amount: number; fee: number }[],
  value: number,
  today: string
): Flow[] {
  return [
    ...trades.flatMap((trade) =>
      trade.kind === 'buy'
        ? [{ date: trade.date, amount: -(trade.amount + trade.fee) }]
        : trade.kind === 'sell'
          ? [{ date: trade.date, amount: trade.amount - trade.fee }]
          : trade.kind === 'dividend'
            ? [{ date: trade.date, amount: trade.amount }]
            : []
    ),
    { date: today, amount: value },
  ];
}
