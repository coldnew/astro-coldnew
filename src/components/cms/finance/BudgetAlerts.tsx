import { useEffect, useState } from 'react';
import {
  type BudgetReport,
  budgetRatio,
  NEAR_BUDGET,
} from '../../FinanceBudget';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';

/** This month's budgets that are overspent or nearly used up. */
export function BudgetAlerts({
  overview,
  call,
  version,
  onShowBudgets,
}: Pick<Shared, 'overview' | 'call' | 'version'> & {
  onShowBudgets: () => void;
}) {
  const [report, setReport] = useState<BudgetReport>();
  const month = dayText(new Date()).slice(0, 7);
  const currency = overview.baseCurrency;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<BudgetReport>('/budgets', undefined, { month, currency })
      .then(setReport)
      .catch(() => {});
  }, [call, version, month, currency]);
  const lines = (report?.lines ?? [])
    .map((line) => ({ line, ratio: budgetRatio(line) }))
    .filter(({ ratio }) => ratio > NEAR_BUDGET)
    .sort((a, b) => b.ratio - a.ratio);
  if (!lines.length) return null;
  return (
    <section className="fin-budget-alerts" aria-labelledby="fin-alerts-title">
      <div className="fin-section-head">
        <h2 id="fin-alerts-title">預算提醒</h2>
        <button type="button" onClick={onShowBudgets}>
          看預算
        </button>
      </div>
      <ul className="fin-recent">
        {lines.map(({ line, ratio }) => (
          <li key={line.id}>
            <span>
              <strong>{line.category || '全部支出'}</strong>
              <small>已用 {Math.round(ratio * 100)}%</small>
            </span>
            <span className={line.remaining < 0 ? 'fin-out' : ''}>
              {line.remaining < 0 ? '超支 ' : '剩 '}
              {money(Math.abs(line.remaining), currency)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
