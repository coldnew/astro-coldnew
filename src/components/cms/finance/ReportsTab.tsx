import { useEffect, useState } from 'react';
import {
  CashflowChart,
  CategoryBars,
  type FinanceReport,
  NetWorthChart,
  reportCsv,
} from '../../FinanceCharts';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { shiftMonth } from './month';
import { ReviewSection } from './ReviewSection';
import { message } from './use-finance';

type ReportPeriod = '12' | 'year' | 'last-year' | 'custom';
/** Cash flow, spending by category, payees and net worth over a period. */
export function ReportsTab({
  overview,
  call,
  version,
  onError,
  onSaved,
  onOpenPage,
}: Shared & { onOpenPage?: (path: string) => void }) {
  const now = new Date();
  const thisMonth = dayText(now).slice(0, 7);
  const [period, setPeriod] = useState<ReportPeriod>('12');
  const [custom, setCustom] = useState({
    from: shiftMonth(thisMonth, -5),
    to: thisMonth,
  });
  const currencies = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ];
  const [currency, setCurrency] = useState(currencies[0] ?? 'TWD');
  const [report, setReport] = useState<FinanceReport>();
  const [open, setOpen] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const year = now.getFullYear();
  const range =
    period === '12'
      ? { from: shiftMonth(thisMonth, -11), to: thisMonth }
      : period === 'year'
        ? { from: `${year}-01`, to: thisMonth }
        : period === 'last-year'
          ? { from: `${year - 1}-01`, to: `${year - 1}-12` }
          : custom;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    if (!range.from || !range.to) return;
    let live = true;
    call<FinanceReport>('/reports', undefined, { ...range, currency })
      .then((data) => live && setReport(data))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, range.from, range.to, currency, version]);
  const download = () => {
    if (!report) return;
    const scale = currency === 'JPY' ? 1 : 100;
    const value = (minor: number) =>
      (minor / scale).toFixed(currency === 'JPY' ? 0 : 2);
    const rows: (string | number)[][] = [
      ['月份', '收入', '支出', '結餘', '淨資產'],
      ...report.months.map((m, i) => [
        m.month,
        value(m.income),
        value(m.expense),
        value(m.income - m.expense),
        value(report.netWorth[i]?.net ?? 0),
      ]),
      [],
      ['類型', '分類', '子分類', '金額'],
      ...(['expense', 'income'] as const).flatMap((type) =>
        report[type].flatMap((item) => [
          [
            type === 'expense' ? '支出' : '收入',
            item.category,
            '',
            value(item.amount),
          ],
          ...item.children.map((child) => [
            type === 'expense' ? '支出' : '收入',
            item.category,
            child.category,
            value(child.amount),
          ]),
        ])
      ),
    ];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([reportCsv(rows)], { type: 'text/csv' })
    );
    link.download = `理財報表-${report.from}-${report.to}-${currency}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const totals = report?.months.reduce(
    (sum, m) => ({
      income: sum.income + m.income,
      expense: sum.expense + m.expense,
    }),
    { income: 0, expense: 0 }
  );
  return (
    <div className="fin-reports">
      <ReviewSection
        call={call}
        version={version}
        onError={onError}
        onSaved={onSaved}
        onOpenPage={onOpenPage}
        currency={currency}
      />
      {/* 回顧 above looks at one month or year; this range drives the trends below. */}
      <h2 className="fin-trend-title">趨勢</h2>
      <div className="fin-filters">
        <select
          aria-label="報表期間"
          value={period}
          onChange={(event) => setPeriod(event.target.value as ReportPeriod)}
        >
          <option value="12">近 12 個月</option>
          <option value="year">今年</option>
          <option value="last-year">去年</option>
          <option value="custom">自訂</option>
        </select>
        {period === 'custom' && (
          <>
            <input
              type="month"
              aria-label="開始月份"
              value={custom.from}
              onChange={(event) =>
                setCustom({ ...custom, from: event.target.value })
              }
            />
            <input
              type="month"
              aria-label="結束月份"
              value={custom.to}
              onChange={(event) =>
                setCustom({ ...custom, to: event.target.value })
              }
            />
          </>
        )}
        {currencies.length > 1 && (
          <select
            aria-label="報表幣別"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {currencies.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
        <button type="button" onClick={download} disabled={!report}>
          匯出 CSV
        </button>
      </div>
      {report && totals && (
        <>
          <div className="fin-metric-group" role="group" aria-label="期間合計">
            <div>
              <span>收入</span>
              <strong className="fin-in">
                {money(totals.income, currency)}
              </strong>
            </div>
            <div>
              <span>支出</span>
              <strong className="fin-out">
                {money(totals.expense, currency)}
              </strong>
              <small>
                平均每月{' '}
                {money(
                  Math.round(totals.expense / report.months.length),
                  currency
                )}
              </small>
            </div>
            <div>
              <span>結餘</span>
              <strong>{money(totals.income - totals.expense, currency)}</strong>
              <small>
                儲蓄率{' '}
                {totals.income
                  ? Math.round(
                      ((totals.income - totals.expense) / totals.income) * 100
                    )
                  : 0}
                %
              </small>
            </div>
          </div>
          <section aria-labelledby="fin-cashflow-title">
            <h2 id="fin-cashflow-title">現金流</h2>
            <CashflowChart report={report} />
          </section>
          <div className="fin-columns">
            <section aria-labelledby="fin-category-title">
              <div className="fin-section-head">
                <h2 id="fin-category-title">分類</h2>
                <div className="fin-kinds" role="tablist" aria-label="分類報表">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={kind === 'expense'}
                    onClick={() => setKind('expense')}
                  >
                    支出
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={kind === 'income'}
                    onClick={() => setKind('income')}
                  >
                    收入
                  </button>
                </div>
              </div>
              <CategoryBars
                items={report[kind]}
                currency={currency}
                label={kind === 'expense' ? '支出分類' : '收入分類'}
                open={open}
                onOpen={setOpen}
              />
            </section>
            <section aria-labelledby="fin-payee-title">
              <h2 id="fin-payee-title">付款對象（支出前 10）</h2>
              <ol className="fin-payees">
                {report.payees.slice(0, 10).map((item) => (
                  <li key={item.payee}>
                    <span>{item.payee}</span>
                    <small>{item.count} 筆</small>
                    <span>{money(item.amount, currency)}</span>
                  </li>
                ))}
              </ol>
            </section>
            {(report.accounts?.length ?? 0) > 0 && (
              <section aria-labelledby="fin-paid-from-title">
                <h2 id="fin-paid-from-title">付款方式</h2>
                <ol className="fin-payees">
                  {report.accounts?.map((item) => {
                    const total = report.months.reduce(
                      (sum, month) => sum + month.expense,
                      0
                    );
                    return (
                      <li key={item.accountId}>
                        <span>
                          {overview.accounts.find(
                            (account) => account.id === item.accountId
                          )?.name ?? '未知帳戶'}
                        </span>
                        <small>
                          {item.count} 筆
                          {total
                            ? `・${Math.round((item.amount / total) * 100)}%`
                            : ''}
                        </small>
                        <span>{money(item.amount, currency)}</span>
                      </li>
                    );
                  })}
                </ol>
              </section>
            )}
          </div>
          <section aria-labelledby="fin-networth-title">
            <h2 id="fin-networth-title">淨資產</h2>
            <NetWorthChart report={report} />
          </section>
        </>
      )}
    </div>
  );
}
