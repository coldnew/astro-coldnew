import type { Entry } from '../finance-app-model';
import type { Schedule } from './schedules';

export type RecurringSuggestion = {
  key: string;
  kind: 'income' | 'expense';
  payee: string;
  category: string;
  accountId: string;
  currency: string;
  /** The latest amount, which a new schedule would use. */
  amount: number;
  /** Amounts differ between payments (within the tolerance). */
  varies: boolean;
  frequency: 'month' | 'week';
  /** The next expected date: the first occurrence a schedule would have. */
  next: string;
  count: number;
  last: string;
};

const DAY = 86_400_000;
const time = (day: string) => Date.parse(`${day}T00:00:00Z`);
const text = (at: number) => new Date(at).toISOString().slice(0, 10);
const addDays = (day: string, days: number) => text(time(day) + days * DAY);
/** Same day of the next month, or that month's last day. */
const nextMonth = (day: string, dayOfMonth: number) => {
  const [y, m] = day.split('-').map(Number);
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return text(Date.UTC(y, m, Math.min(dayOfMonth, last)));
};
const RULES = {
  month: { min: 26, max: 35, days: 31 },
  week: { min: 6, max: 8, days: 7 },
} as const;
/** How far amounts may stray from the latest one. */
const TOLERANCE = 0.15;
/** Payments looked at per payee, newest. */
const RECENT = 6;

/**
 * Payments that repeat monthly or weekly (same kind, account and payee, at
 * least three times, amounts within 15% of the latest) and have no schedule
 * yet. Ones that stopped (the next payment is long overdue) are left out.
 */
export function detectRecurring(
  entries: Entry[],
  schedules: Pick<Schedule, 'kind' | 'accountId' | 'payee'>[],
  today: string
): RecurringSuggestion[] {
  const covered = new Set(
    schedules.map((row) => `${row.kind}|${row.accountId}|${row.payee}`)
  );
  const groups = new Map<string, Entry[]>();
  for (const entry of entries) {
    if (entry.deleted || !entry.payee.trim()) continue;
    if (entry.kind !== 'income' && entry.kind !== 'expense') continue;
    const key = `${entry.kind}|${entry.accountId}|${entry.payee}`;
    if (covered.has(key)) continue;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  const found: RecurringSuggestion[] = [];
  for (const [key, all] of groups) {
    const items = [...all]
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-RECENT);
    if (items.length < 3) continue;
    const gaps = items
      .slice(1)
      .map((item, i) => (time(item.date) - time(items[i].date)) / DAY);
    const frequency = (['month', 'week'] as const).find((name) =>
      gaps.every((gap) => gap >= RULES[name].min && gap <= RULES[name].max)
    );
    if (!frequency) continue;
    const latest = items[items.length - 1];
    if (
      items.some(
        (item) =>
          Math.abs(item.amount - latest.amount) > latest.amount * TOLERANCE
      )
    )
      continue;
    let next =
      frequency === 'month'
        ? nextMonth(latest.date, Number(latest.date.slice(8)))
        : addDays(latest.date, 7);
    // Stopped: a whole period overdue.
    if (time(next) + RULES[frequency].days * DAY < time(today)) continue;
    // A payment a week or more late is taken as skipped this time.
    while (time(next) < time(today) - 7 * DAY)
      next =
        frequency === 'month'
          ? nextMonth(next, Number(latest.date.slice(8)))
          : addDays(next, 7);
    found.push({
      key,
      kind: latest.kind as 'income' | 'expense',
      payee: latest.payee,
      category: latest.category,
      accountId: latest.accountId,
      currency: latest.currency,
      amount: latest.amount,
      varies: items.some((item) => item.amount !== latest.amount),
      frequency,
      next,
      count: all.length,
      last: latest.date,
    });
  }
  return found.sort(
    (a, b) => b.count - a.count || a.next.localeCompare(b.next)
  );
}
