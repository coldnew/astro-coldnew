export type StockPoint = { date: string; close: number };

/**
 * Closes stored in MDX as `YYYY-MM-DD:price` separated by spaces, oldest
 * first. Malformed entries are skipped, and dates are kept in order.
 */
export function parseStockPrices(text: string): StockPoint[] {
  const points: StockPoint[] = [];
  for (const part of text.trim().split(/\s+/)) {
    const match = /^(\d{4}-\d{2}-\d{2}):(\d+(?:\.\d+)?)$/.exec(part);
    if (!match) continue;
    const close = Number(match[2]);
    const last = points.at(-1);
    if (close > 0 && (!last || match[1] > last.date))
      points.push({ date: match[1], close });
  }
  return points;
}

export const formatStockPrices = (rows: [string, string][]) =>
  rows.map(([date, close]) => `${date}:${close}`).join(' ');

/** First and last close, the change between them, and the range. */
export function stockSummary(points: StockPoint[]) {
  if (!points.length) return null;
  const first = points[0];
  const last = points[points.length - 1];
  const closes = points.map((p) => p.close);
  return {
    first,
    last,
    change: last.close - first.close,
    percent: ((last.close - first.close) / first.close) * 100,
    high: Math.max(...closes),
    low: Math.min(...closes),
  };
}
