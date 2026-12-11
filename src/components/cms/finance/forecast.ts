import { isLiability } from '../finance-app-model';
import type { Account } from './finance-types';
import type { Occurrence } from './schedules';

export type ForecastPoint = { date: string; balance: number };
export type ForecastLow = { date: string; balance: number };
export type CurrencyForecast = {
  currency: string;
  start: number;
  end: number;
  low: ForecastLow;
  /** One point per day from `from` to the last day, inclusive. */
  points: ForecastPoint[];
};
export type AccountForecast = {
  id: string;
  start: number;
  end: number;
  low: ForecastLow;
};
export type Forecast = {
  currencies: CurrencyForecast[];
  accounts: AccountForecast[];
  /** Asset accounts expected to drop below zero, earliest first. */
  shortfalls: AccountForecast[];
  /** Scheduled items counted in the forecast. */
  counted: number;
};

const addDays = (date: string, days: number) => {
  const at = new Date(`${date}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + days);
  return at.toISOString().slice(0, 10);
};

/**
 * Cash balances from `from` for `days` days, applying scheduled bills, income
 * and transfers on their due dates. Unrecorded overdue items count on `from`,
 * since they are still expected. Investment holdings are left out: only cash
 * moves on a schedule. A transfer into an account in another currency only
 * leaves its source, because the schedule does not say how much arrives.
 */
export function forecastBalances(
  accounts: Account[],
  occurrences: Occurrence[],
  { from, days }: { from: string; days: number }
): Forecast {
  const open = accounts.filter((item) => !item.archived);
  const byId = new Map(open.map((item) => [item.id, item]));
  const last = addDays(from, Math.max(days, 0));
  const changes = new Map<string, Map<string, number>>();
  const change = (date: string, id: string, amount: number) => {
    const day = changes.get(date) ?? new Map<string, number>();
    day.set(id, (day.get(id) ?? 0) + amount);
    changes.set(date, day);
  };
  let counted = 0;
  for (const item of occurrences) {
    const date = item.date < from ? from : item.date;
    const source = byId.get(item.accountId);
    if (date > last || !source) continue;
    counted += 1;
    if (item.kind === 'transfer') {
      change(date, source.id, -item.amount);
      const target = item.toAccountId ? byId.get(item.toAccountId) : undefined;
      if (target && target.currency === source.currency)
        change(date, target.id, item.amount);
    } else {
      change(
        date,
        source.id,
        item.kind === 'expense' ? -item.amount : item.amount
      );
    }
  }
  const balance = new Map(open.map((item) => [item.id, item.balance]));
  const lows = new Map(
    open.map((item) => [item.id, { date: from, balance: item.balance }])
  );
  const currencies = [...new Set(open.map((item) => item.currency))];
  const sum = (currency: string) =>
    open
      .filter((item) => item.currency === currency)
      .reduce((total, item) => total + (balance.get(item.id) ?? 0), 0);
  const series = new Map(currencies.map((c) => [c, [] as ForecastPoint[]]));
  for (let date = from; date <= last; date = addDays(date, 1)) {
    for (const [id, amount] of changes.get(date) ?? []) {
      const next = (balance.get(id) ?? 0) + amount;
      balance.set(id, next);
      const low = lows.get(id);
      if (low && next < low.balance) lows.set(id, { date, balance: next });
    }
    for (const currency of currencies)
      series.get(currency)?.push({ date, balance: sum(currency) });
  }
  const accountsOut = open.map((item) => ({
    id: item.id,
    start: item.balance,
    end: balance.get(item.id) ?? item.balance,
    low: lows.get(item.id) ?? { date: from, balance: item.balance },
  }));
  return {
    currencies: currencies.map((currency) => {
      const points = series.get(currency) ?? [];
      const low = points.reduce(
        (min, point) => (point.balance < min.balance ? point : min),
        points[0] ?? { date: from, balance: 0 }
      );
      return {
        currency,
        start: points[0]?.balance ?? 0,
        end: points.at(-1)?.balance ?? 0,
        low: { date: low.date, balance: low.balance },
        points,
      };
    }),
    accounts: accountsOut,
    shortfalls: accountsOut
      .filter((item) => {
        const account = byId.get(item.id);
        return (
          account &&
          !isLiability(account.type) &&
          item.low.balance < 0 &&
          item.low.balance < item.start
        );
      })
      .sort((a, b) => a.low.date.localeCompare(b.low.date)),
    counted,
  };
}
