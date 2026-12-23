import { useEffect, useState } from 'react';
import {
  accountTypeLabel,
  type Entry,
  entryCategory,
  isLiability,
  money,
  periodRange,
  signedAmount,
  totals,
} from '../finance-app-model';
import { CreditMeter } from './AccountsTab';
import { BudgetAlerts } from './BudgetAlerts';
import { ForecastSection } from './ForecastSection';
import type { Shared } from './finance-types';
import { GoalsSummary } from './GoalsSummary';
import type { Holding } from './InvestmentsTab';
import { signedPercent } from './investment-account';
import { QuickEntrySlot } from './QuickEntry';
import type { Occurrence } from './schedules';
import type { PriceRow } from './stock-sheet';
import { dayGain } from './watch-rows';

export function OverviewTab(
  props: Shared & {
    focusEntry: number;
    onShowAccount: (id: string) => void;
    onShowBills: () => void;
    onShowGoals: () => void;
    onShowBudgets: () => void;
    onShowInvestments: () => void;
    onOpenPage: (path: string) => void;
  }
) {
  const { overview, call, version, onShowAccount } = props;
  // undefined: not loaded (offline), so the month shows — rather than a false 0.
  const [month, setMonth] = useState<Entry[]>();
  const [due, setDue] = useState<Occurrence[]>([]);
  const [recent, setRecent] = useState<Entry[]>([]);
  const [holdings, setHoldings] = useState<Holding[]>([]);
  const [prices, setPrices] = useState<Record<string, PriceRow[]>>({});
  const investing = overview.accounts.some(
    (item) => item.type === 'investment' && !item.archived
  );
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    const range = periodRange('month');
    call<{ entries: Entry[] }>('/transactions', undefined, {
      from: range.from,
      to: range.to,
      limit: '5000',
    })
      .then((data) => setMonth(data.entries))
      .catch(() => {});
    call<{ entries: Entry[] }>('/transactions', undefined, { limit: '8' })
      .then((data) => setRecent(data.entries))
      .catch(() => {});
    call<{ upcoming: Occurrence[] }>('/schedules', undefined, { days: '7' })
      .then((data) => setDue(data.upcoming))
      .catch(() => {});
  }, [call, version]);
  // 今日投資: holdings and their last two closes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    if (!investing) return;
    let live = true;
    call<{ holdings: Holding[] }>('/investments')
      .then(async ({ holdings: next }) => {
        const held = next.filter((item) => Number(item.quantity) > 0);
        const symbols = [...new Set(held.map((item) => item.symbol))]
          .slice(0, 100)
          .join(',');
        const result = symbols
          ? await call<{ prices: Record<string, PriceRow[]> }>(
              '/investments/prices',
              undefined,
              { symbols, limit: '2' }
            )
          : { prices: {} };
        if (!live) return;
        setHoldings(held);
        setPrices(result.prices);
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [call, version, investing]);
  const gains = dayGain(holdings, prices);
  const marketValue = holdings.reduce<Record<string, number>>((sum, item) => {
    sum[item.currency] = (sum[item.currency] ?? 0) + item.value;
    return sum;
  }, {});
  const open = overview.accounts.filter((item) => !item.archived);
  const currencies = [...new Set(open.map((item) => item.currency))];
  const flows = month ? totals(month) : undefined;
  const name = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  return (
    <div className="fin-overview">
      <QuickEntrySlot {...props} focus={props.focusEntry} />
      {currencies.length > 1 && (
        <div className="fin-total" role="group" aria-label="合計淨資產">
          合計淨資產（{overview.baseCurrency}）
          <strong>{money(overview.total.net, overview.baseCurrency)}</strong>
          {overview.total.missing.length > 0 && (
            <small className="fin-out">
              未計入 {overview.total.missing.join('、')}（請在「帳戶」設定匯率）
            </small>
          )}
        </div>
      )}
      <div className="fin-metrics" role="group" aria-label="總覽">
        {currencies.map((currency) => {
          const own = open.filter((item) => item.currency === currency);
          const assets = own
            .filter((item) => !isLiability(item.type))
            .reduce(
              (sum, item) => sum + item.balance + (item.invested ?? 0),
              0
            );
          const debts = own
            .filter((item) => isLiability(item.type))
            .reduce((sum, item) => sum + item.balance, 0);
          const flow = flows && (flows[currency] ?? { income: 0, expense: 0 });
          const flowMoney = (value: number | undefined) =>
            value === undefined ? '—' : money(value, currency);
          return (
            <div key={currency} className="fin-metric-group">
              <div>
                <span>淨資產（{currency}）</span>
                <strong>{money(assets + debts, currency)}</strong>
                <small>
                  資產 {money(assets, currency)} · 負債 {money(debts, currency)}
                </small>
              </div>
              <div>
                <span>本月收入</span>
                <strong className="fin-in">{flowMoney(flow?.income)}</strong>
              </div>
              <div>
                <span>本月支出</span>
                <strong className="fin-out">{flowMoney(flow?.expense)}</strong>
                <small>
                  {flow
                    ? `結餘 ${money(flow.income - flow.expense, currency)}`
                    : '離線中，連線後顯示本月收支'}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      {Object.keys(marketValue).length > 0 && (
        <button
          type="button"
          className="fin-today"
          aria-label="今日投資，打開投資"
          onClick={props.onShowInvestments}
        >
          <span className="fin-today-title">今日投資</span>
          {Object.entries(marketValue).map(([currency, value]) => {
            const gain = gains[currency];
            return (
              <span key={currency} className="fin-today-row">
                <span>
                  <small>市值</small>
                  <strong>{money(value, currency)}</strong>
                </span>
                <span>
                  <small>今日</small>
                  <strong
                    className={
                      gain === undefined
                        ? 'fin-muted'
                        : gain < 0
                          ? 'fin-out'
                          : 'fin-in'
                    }
                  >
                    {gain === undefined
                      ? '—'
                      : `${gain >= 0 ? '+' : ''}${money(gain, currency)}`}
                  </strong>
                  {gain !== undefined && value - gain ? (
                    <small>{signedPercent(gain / (value - gain), 2)}</small>
                  ) : null}
                </span>
              </span>
            );
          })}
        </button>
      )}
      {due.length > 0 && (
        <section className="fin-due-summary" aria-labelledby="fin-due-title">
          <div className="fin-section-head">
            <h2 id="fin-due-title">即將到期</h2>
            <button type="button" onClick={props.onShowBills}>
              看全部帳單
            </button>
          </div>
          <ul className="fin-recent">
            {due.slice(0, 6).map((item) => (
              <li key={`${item.scheduleId}-${item.date}`}>
                <span>
                  <strong
                    className={item.status === 'overdue' ? 'fin-out' : ''}
                  >
                    {item.payee || item.category || '轉帳'}
                  </strong>
                  <small>
                    {item.date}
                    {item.status === 'overdue'
                      ? ' · 已逾期'
                      : item.status === 'due'
                        ? ' · 今天'
                        : ''}
                  </small>
                </span>
                <span>
                  {money(
                    item.kind === 'expense' ? -item.amount : item.amount,
                    item.currency
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <BudgetAlerts
        overview={overview}
        call={call}
        version={version}
        onShowBudgets={props.onShowBudgets}
      />
      <ForecastSection
        overview={overview}
        call={call}
        version={version}
        onShowBills={props.onShowBills}
        onShowAccount={onShowAccount}
      />
      <GoalsSummary
        call={call}
        version={version}
        onShowGoals={props.onShowGoals}
      />
      <div className="fin-columns">
        <section aria-labelledby="fin-accounts-title">
          <h2 id="fin-accounts-title">帳戶</h2>
          <ul className="fin-account-list">
            {open.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onShowAccount(item.id)}>
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {accountTypeLabel(item.type)}
                      {item.invested
                        ? ` · 現金 ${money(item.balance, item.currency)} · 市值 ${money(item.invested, item.currency)}`
                        : ''}
                    </small>
                    <CreditMeter account={item} />
                  </span>
                  <span className={item.balance < 0 ? 'fin-out' : ''}>
                    {money(item.balance + (item.invested ?? 0), item.currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="fin-recent-title">
          <h2 id="fin-recent-title">最近的交易</h2>
          {recent.length ? (
            <ul className="fin-recent">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <strong>{entry.payee || entryCategory(entry)}</strong>
                    <small>
                      {entry.date} · {entryCategory(entry)} ·{' '}
                      {name(entry.accountId)}
                    </small>
                  </span>
                  <span
                    className={signedAmount(entry) < 0 ? 'fin-out' : 'fin-in'}
                  >
                    {entry.kind === 'transfer'
                      ? money(entry.amount, entry.currency)
                      : money(signedAmount(entry), entry.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="fin-muted">還沒有交易。</p>
          )}
        </section>
      </div>
    </div>
  );
}
