export type HoldingValue = {
  accountId: string;
  symbol: string;
  name: string;
  currency: string;
  value: number;
};
export type Slice = {
  key: string;
  label: string;
  value: number;
  share: number;
};
export type Allocation = { currency: string; total: number; slices: Slice[] };

/**
 * Market value split by holding or by account, per currency, largest
 * first. Holdings without value (sold or unpriced) are left out.
 */
export function allocation(
  holdings: HoldingValue[],
  by: 'holding' | 'account',
  accountName: (id: string) => string
): Allocation[] {
  const groups = new Map<string, Map<string, Omit<Slice, 'share'>>>();
  for (const item of holdings) {
    if (item.value <= 0) continue;
    const key = by === 'holding' ? item.symbol : item.accountId;
    const label =
      by === 'holding'
        ? item.name
          ? `${item.symbol} ${item.name}`
          : item.symbol
        : accountName(item.accountId);
    const slices = groups.get(item.currency) ?? new Map();
    const slice = slices.get(key) ?? { key, label, value: 0 };
    slice.value += item.value;
    slices.set(key, slice);
    groups.set(item.currency, slices);
  }
  return [...groups]
    .map(([currency, slices]) => {
      const total = [...slices.values()].reduce((sum, s) => sum + s.value, 0);
      return {
        currency,
        total,
        slices: [...slices.values()]
          .map((slice) => ({ ...slice, share: slice.value / total }))
          .sort((a, b) => b.value - a.value || a.label.localeCompare(b.label)),
      };
    })
    .sort((a, b) => a.currency.localeCompare(b.currency));
}

export type PerformancePoint = {
  date: string;
  currencies: {
    currency: string;
    value: number;
    cost: number;
    income: number;
  }[];
};

/**
 * One currency's series: value and cost at each month end, and the total
 * gain (unrealized plus realized and dividends) at the start and the end.
 */
export function performanceSeries(
  points: PerformancePoint[],
  currency: string
) {
  const rows = points.map((point) => {
    const row = point.currencies.find((item) => item.currency === currency);
    return {
      date: point.date,
      value: row?.value ?? 0,
      cost: row?.cost ?? 0,
      income: row?.income ?? 0,
    };
  });
  const gain = (row: (typeof rows)[number] | undefined) =>
    row ? row.value - row.cost + row.income : 0;
  return {
    rows,
    startGain: gain(rows[0]),
    endGain: gain(rows.at(-1)),
  };
}
