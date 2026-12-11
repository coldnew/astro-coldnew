/**
 * The weeks of a `YYYY-MM` month for a Sunday-first calendar; days outside
 * the month are null.
 */
export function monthWeeks(month: string): (string | null)[][] {
  const [year, number] = month.split('-').map(Number);
  const first = new Date(Date.UTC(year, number - 1, 1));
  const days = new Date(Date.UTC(year, number, 0)).getUTCDate();
  const cells: (string | null)[] = Array(first.getUTCDay()).fill(null);
  for (let day = 1; day <= days; day += 1)
    cells.push(`${month}-${String(day).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

type Due = {
  kind: string;
  status: string;
  amount: number;
  currency: string;
};
export type MonthTotals = {
  currency: string;
  bills: number;
  paid: number;
  open: number;
  income: number;
};

/**
 * Per currency: bills due in the month, how much of that is paid and still
 * open, and expected income. Skipped occurrences and transfers count in
 * neither.
 */
export function monthTotals(items: Due[]): MonthTotals[] {
  const totals = new Map<string, MonthTotals>();
  for (const item of items) {
    if (item.status === 'skipped' || item.kind === 'transfer') continue;
    const row = totals.get(item.currency) ?? {
      currency: item.currency,
      bills: 0,
      paid: 0,
      open: 0,
      income: 0,
    };
    if (item.kind === 'income') row.income += item.amount;
    else {
      row.bills += item.amount;
      if (item.status === 'paid') row.paid += item.amount;
      else row.open += item.amount;
    }
    totals.set(item.currency, row);
  }
  return [...totals.values()];
}
