import { CURRENCIES } from '../../scripts/finance/finance-currencies.mjs';

/**
 * Budget progress for one month. Presentational only: the data comes from
 * the private notes server, so static Blog output never reads the ledger.
 */
export type BudgetLine = {
  id: string;
  defaultId: string | null;
  category: string;
  amount: number;
  carry: number;
  available: number;
  spent: number;
  remaining: number;
  rollover: number;
  override: boolean;
};
export type BudgetReport = {
  month: string;
  currency: string;
  lines: BudgetLine[];
  total: number;
  unbudgeted: { category: string; spent: number }[];
};

const DECIMALS: Record<string, number> = CURRENCIES;
const money = (minor: number, currency: string) =>
  new Intl.NumberFormat('zh-TW', {
    style: 'currency',
    currencyDisplay: 'code',
    currency,
    maximumFractionDigits: DECIMALS[currency] ?? 2,
  }).format(minor / 10 ** (DECIMALS[currency] ?? 2));

/**
 * Share of a budget line in use: above 1 when overspent (spending with
 * nothing available counts as over); above 0.85 is near the limit.
 */
export const budgetRatio = (line: Pick<BudgetLine, 'available' | 'spent'>) =>
  line.available > 0 ? line.spent / line.available : line.spent > 0 ? 1.01 : 0;
export const NEAR_BUDGET = 0.85;

/** Days left in `month` counting today, when it is the current month. */
function daysLeft(month: string, today = new Date()) {
  const current = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
  if (month !== current) return 0;
  const last = new Date(today.getFullYear(), today.getMonth() + 1, 0).getDate();
  return last - today.getDate() + 1;
}

export function FinanceBudget({
  report,
  actions,
}: {
  report?: BudgetReport;
  /** Edit buttons for a line (the finance app); omitted in notes. */
  actions?: (line: BudgetLine) => React.ReactNode;
}) {
  if (!report)
    return (
      <aside className="finance-view finance-private-placeholder">
        私人預算：請在筆記工作區中開啟。此檢視不會公開到 Blog。
      </aside>
    );
  const days = daysLeft(report.month);
  return (
    <div
      className="fin-budget"
      role="group"
      aria-label={`${report.month} 預算`}
    >
      {report.lines.length === 0 && (
        <p className="fin-muted">這個月份沒有 {report.currency} 預算。</p>
      )}
      <ul>
        {report.lines.map((line) => {
          const ratio = budgetRatio(line);
          const label = line.category || '全部支出';
          return (
            <li key={line.id} aria-label={`預算 ${label}`}>
              <div className="fin-budget-head">
                <strong>{label}</strong>
                {line.override && <small>（本月調整）</small>}
                {line.rollover ? <small>（結轉）</small> : null}
                <span
                  className={line.remaining < 0 ? 'fin-out' : ''}
                  title="剩餘"
                >
                  {line.remaining < 0 ? '超支 ' : '剩 '}
                  {money(Math.abs(line.remaining), report.currency)}
                </span>
              </div>
              <div
                className={`fin-budget-bar ${ratio > 1 ? 'over' : ratio > NEAR_BUDGET ? 'near' : ''}`}
                role="progressbar"
                aria-label={`${label} 已用`}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(Math.min(ratio, 1) * 100)}
              >
                <span style={{ width: `${Math.min(ratio, 1) * 100}%` }} />
              </div>
              <small className="fin-muted">
                已用 {money(line.spent, report.currency)} ／ 可用{' '}
                {money(line.available, report.currency)}
                {line.carry
                  ? `（本月 ${money(line.amount, report.currency)}，結轉 ${money(line.carry, report.currency)}）`
                  : ''}
                {days && line.remaining > 0
                  ? ` · 每天約 ${money(Math.floor(line.remaining / days), report.currency)}`
                  : ''}
              </small>
              {actions?.(line)}
            </li>
          );
        })}
      </ul>
      {report.unbudgeted.length > 0 && (
        <p className="fin-muted fin-budget-unbudgeted">
          沒有預算的支出：
          {report.unbudgeted
            .map(
              (item) => `${item.category} ${money(item.spent, report.currency)}`
            )
            .join('、')}
        </p>
      )}
    </div>
  );
}
