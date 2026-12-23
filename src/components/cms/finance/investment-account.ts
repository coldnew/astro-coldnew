import type { Holding } from './InvestmentsTab';

export const RANGES = [
  ['1w', '1週'],
  ['1m', '1個月'],
  ['3m', '3個月'],
  ['6m', '6個月'],
  ['1y', '1年'],
  ['2y', '2年'],
  ['5y', '5年'],
] as const;
export type Range = (typeof RANGES)[number][0];

/** What /investments/performance returns for one account. */
export type AccountPoint = {
  date: string;
  cash?: number;
  currencies: { currency: string; value: number; cost: number }[];
};
export type PriceHistory = Record<string, { date: string; price: string }[]>;

/** The account's value at each point: cash plus holdings in its currency. */
export const accountSeries = (points: AccountPoint[], currency: string) =>
  points.map(
    (point) =>
      (point.cash ?? 0) +
      (point.currencies.find((item) => item.currency === currency)?.value ?? 0)
  );

/** Change from the first point to the last, and as a ratio of the first. */
export function seriesChange(series: number[]) {
  const first = series[0] ?? 0;
  const amount = (series.at(-1) ?? 0) - first;
  return { amount, ratio: first ? amount / first : null };
}

/** Holdings still held, largest value first. */
export const heldNow = (holdings: Holding[]) =>
  holdings
    .filter((item) => Number(item.quantity) > 0)
    .sort((a, b) => b.value - a.value);

/** The last close against the one before it; null with fewer than two. */
export function dailyChange(history: { price: string }[] = []) {
  if (history.length < 2) return null;
  const before = Number(history.at(-2)?.price);
  const last = Number(history.at(-1)?.price);
  return before ? (last - before) / before : null;
}

/**
 * The holding that gained most this month: its last close against the
 * last close before the month began (or the month's first, if none).
 */
export function monthBest(
  holdings: Holding[],
  prices: PriceHistory,
  today: string
) {
  const start = `${today.slice(0, 7)}-01`;
  let best: { symbol: string; ratio: number } | null = null;
  for (const item of holdings) {
    const history = prices[item.symbol] ?? [];
    const base =
      history.filter((row) => row.date < start).at(-1) ??
      history.find((row) => row.date >= start);
    const last = history.at(-1);
    if (!base || !last || base === last || !Number(base.price)) continue;
    const ratio =
      (Number(last.price) - Number(base.price)) / Number(base.price);
    if (!best || ratio > best.ratio) best = { symbol: item.symbol, ratio };
  }
  return best;
}

/** Signed percent, 「+1.7%」. */
export const signedPercent = (ratio: number, digits = 1) =>
  `${ratio >= 0 ? '+' : '−'}${Math.abs(ratio * 100).toFixed(digits)}%`;

/**
 * An SVG polyline's points for `values` in a `width`×`height` box, with
 * the lowest value at the bottom. One value draws a flat line.
 */
export function linePoints(values: number[], width: number, height: number) {
  if (!values.length) return '';
  const min = Math.min(...values);
  const span = Math.max(...values) - min || 1;
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values
    .map((value, i) => {
      const x = values.length > 1 ? i * step : width / 2;
      const y = height - ((value - min) / span) * height;
      return `${Math.round(x * 10) / 10},${Math.round(y * 10) / 10}`;
    })
    .join(' ');
}
