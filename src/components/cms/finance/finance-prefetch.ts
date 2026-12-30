import { dayText, periodRange } from '../finance-app-model';
import { shiftMonth } from './month';
import { financeRequest } from './use-finance';

type Overview = {
  baseCurrency: string;
  accounts: { currency: string; type?: string; archived?: unknown }[];
};

/**
 * FIN-OFF04: the reads each tab makes when it first opens, with the same
 * params in the same order, so the copies kept by financeRequest match the
 * keys the tabs ask for offline. Keep in step with the tabs' default state.
 */
export function defaultReads(overview: Overview, today = new Date()) {
  const thisMonth = dayText(today).slice(0, 7);
  const month = periodRange('month', today);
  const currency = overview.accounts[0]?.currency ?? 'TWD';
  const reads: [string, Record<string, string>][] = [
    // 總覽
    ['/transactions', { from: month.from, to: month.to, limit: '5000' }],
    ['/transactions', { limit: '8' }],
    ['/schedules', { days: '7' }],
    ['/schedules', { days: '30' }],
    ['/budgets', { month: thisMonth, currency: overview.baseCurrency }],
    ['/goals', {}],
    // 交易
    ['/transactions', { limit: '2000', from: month.from, to: month.to }],
    // 預算、報表
    ['/budgets', { month: thisMonth, currency }],
    ['/reports', { from: shiftMonth(thisMonth, -11), to: thisMonth, currency }],
    ['/review', { period: 'month', at: shiftMonth(thisMonth, -1), currency }],
    // 帳單
    ['/schedules/calendar', { month: thisMonth }],
    // 設定
    ['/tags', {}],
    ['/payees', {}],
    ['/rates', {}],
    ['/watchlist', {}],
    // 投資 is always in the phone tab bar, even with no investment account.
    ['/investments', {}],
  ];
  return reads;
}

/** Fetches every default read one at a time; a failed one is skipped. */
export async function prefetchFinance(workspace: string, overview: Overview) {
  const seen = new Set<string>();
  for (const [route, params] of defaultReads(overview)) {
    const key = route + JSON.stringify(params);
    if (seen.has(key)) continue;
    seen.add(key);
    await financeRequest(workspace, route, undefined, params).catch(() => {});
  }
  // 投資's quotes: the same symbols, in the same order, as Watchlist asks.
  const get = <T>(route: string) =>
    financeRequest<T>(workspace, route).catch(() => undefined);
  const brokers = overview.accounts.some(
    (item) => item.type === 'investment' && !item.archived
  );
  const holdings = brokers
    ? ((await get<{ holdings: { symbol: string }[] }>('/investments'))
        ?.holdings ?? [])
    : [];
  const watch =
    (await get<{ watchlist: { symbol: string }[] }>('/watchlist'))?.watchlist ??
    [];
  const symbols = [
    ...new Set([...holdings, ...watch].map((item) => item.symbol)),
  ]
    .slice(0, 100)
    .join(',');
  if (symbols)
    await financeRequest(workspace, '/investments/prices', undefined, {
      symbols,
      limit: '2',
    }).catch(() => {});
}
