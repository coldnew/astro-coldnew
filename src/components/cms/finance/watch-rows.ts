import type { Holding } from './InvestmentsTab';
import type { PriceRow } from './stock-sheet';

/** A saved watchlist row (GET /watchlist). */
export type WatchItem = {
  symbol: string;
  name: string;
  priceMinor: number | null;
  tradeDate: string | null;
};

export type WatchRow = {
  symbol: string;
  name: string;
  currency: string;
  price: number | null;
  date: string;
  /** Against the close before; null with fewer than two closes. */
  change: number | null;
  ratio: number | null;
  /** The largest holding of this symbol, when held. */
  held?: Holding;
};

/**
 * Held and watched symbols as one list, each with its latest close and the
 * change since the close before. Holdings come first, then the rest by symbol.
 */
export function watchRows(
  watch: WatchItem[],
  holdings: Holding[],
  prices: Record<string, PriceRow[]>
): WatchRow[] {
  const held = new Map<string, Holding>();
  for (const item of holdings)
    if (
      Number(item.quantity) > 0 &&
      (held.get(item.symbol)?.value ?? -1) < item.value
    )
      held.set(item.symbol, item);
  const symbols = [
    ...[...held.keys()].sort(),
    ...watch.map((item) => item.symbol).filter((symbol) => !held.has(symbol)),
  ];
  return symbols.map((symbol) => {
    const holding = held.get(symbol);
    const saved = watch.find((item) => item.symbol === symbol);
    const rows = prices[symbol] ?? [];
    const last = rows.at(-1);
    const before = rows.at(-2);
    const price = last
      ? Number(last.price)
      : saved?.priceMinor != null
        ? saved.priceMinor / 100
        : holding?.price != null
          ? Number(holding.price)
          : null;
    const change =
      last && before ? Number(last.price) - Number(before.price) : null;
    return {
      symbol,
      name: holding?.name || saved?.name || '',
      currency: holding?.currency ?? (/^[A-Z]/.test(symbol) ? 'USD' : 'TWD'),
      price,
      date: last?.date ?? saved?.tradeDate ?? holding?.priceDate ?? '',
      change,
      ratio:
        change !== null && Number(before?.price)
          ? change / Number(before?.price)
          : null,
      held: holding,
    };
  });
}

/**
 * Today's gain or loss of all holdings, in minor units per currency:
 * shares × the change since the close before.
 */
export function dayGain(
  holdings: Holding[],
  prices: Record<string, PriceRow[]>
): Record<string, number> {
  const sum: Record<string, number> = {};
  for (const item of holdings) {
    const rows = prices[item.symbol] ?? [];
    const quantity = Number(item.quantity);
    if (!(quantity > 0) || rows.length < 2) continue;
    const change = Number(rows.at(-1)?.price) - Number(rows.at(-2)?.price);
    sum[item.currency] =
      (sum[item.currency] ?? 0) + Math.round(change * quantity * 100);
  }
  return sum;
}
