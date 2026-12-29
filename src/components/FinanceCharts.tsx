/**
 * Finance charts drawn with plain HTML and SVG (no chart library, no
 * network). Data comes from the private notes server.
 */
export type FinanceReport = {
  from: string;
  to: string;
  currency: string;
  months: { month: string; income: number; expense: number }[];
  expense: CategoryTotal[];
  income: CategoryTotal[];
  payees: { payee: string; amount: number; count: number }[];
  /** Spending by the account that paid; older servers leave it out. */
  accounts?: { accountId: string; amount: number; count: number }[];
  netWorth: {
    month: string;
    assets: number;
    liabilities: number;
    net: number;
  }[];
};
export type CategoryTotal = {
  category: string;
  amount: number;
  children: { category: string; amount: number }[];
};

import { CURRENCIES } from '../../scripts/finance/finance-currencies.mjs';

const DECIMALS: Record<string, number> = CURRENCIES;
export const chartMoney = (minor: number, currency: string, compact = false) =>
  new Intl.NumberFormat('zh-TW', {
    style: compact ? 'decimal' : 'currency',
    currencyDisplay: 'code',
    currency,
    notation: compact ? 'compact' : 'standard',
    useGrouping: true, // compact zh-TW drops the comma under 10,000 (-2074 next to 5.6萬)
    maximumFractionDigits: compact ? 1 : (DECIMALS[currency] ?? 2),
  }).format(minor / 10 ** (DECIMALS[currency] ?? 2));

/** Income and expense bars per month, with the net below. */
export function CashflowChart({ report }: { report: FinanceReport }) {
  const max = Math.max(
    1,
    ...report.months.flatMap((m) => [m.income, m.expense])
  );
  return (
    <figure className="fin-chart" aria-label="每月現金流">
      {/* Newest first in a row-reverse strip: left to right still reads old → new,
          and a narrow screen opens scrolled to the latest months. */}
      <div className="fin-cashflow">
        {[...report.months].reverse().map((m) => (
          <div
            key={m.month}
            className="fin-cashflow-month"
            title={`${m.month} 收入 ${chartMoney(m.income, report.currency)}，支出 ${chartMoney(m.expense, report.currency)}`}
          >
            <div className="fin-cashflow-bars">
              <span
                className="income"
                style={{ height: `${(m.income / max) * 100}%` }}
              />
              <span
                className="expense"
                style={{ height: `${(m.expense / max) * 100}%` }}
              />
            </div>
            <small>{m.month.slice(2).replace('-', '/')}</small>
            <small className={m.income - m.expense < 0 ? 'fin-out' : 'fin-in'}>
              {chartMoney(m.income - m.expense, report.currency, true)}
            </small>
          </div>
        ))}
      </div>
      <figcaption>
        <span className="fin-legend income">收入</span>
        <span className="fin-legend expense">支出</span>
        <span className="fin-muted">（下方為結餘）</span>
      </figcaption>
    </figure>
  );
}

/** Horizontal bars per category; a category opens to its sub-categories. */
export function CategoryBars({
  items,
  currency,
  label,
  open,
  onOpen,
}: {
  items: CategoryTotal[];
  currency: string;
  label: string;
  open?: string;
  onOpen?: (category: string) => void;
}) {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  const max = Math.max(1, ...items.map((item) => item.amount));
  if (!items.length) return <p className="fin-muted">這段期間沒有{label}。</p>;
  return (
    <ul className="fin-bars" aria-label={label}>
      {items.map((item) => (
        <li key={item.category}>
          <button
            type="button"
            className="fin-bar-row"
            aria-expanded={
              item.children.length ? open === item.category : undefined
            }
            onClick={() =>
              onOpen?.(open === item.category ? '' : item.category)
            }
          >
            <span className="fin-bar-label">{item.category}</span>
            <span className="fin-bar-track">
              <span style={{ width: `${(item.amount / max) * 100}%` }} />
            </span>
            <span className="fin-bar-value">
              {chartMoney(item.amount, currency)}
              <small>
                {' '}
                {total ? Math.round((item.amount / total) * 100) : 0}%
              </small>
            </span>
          </button>
          {open === item.category && item.children.length > 0 && (
            <ul
              className="fin-bars fin-bars-sub"
              aria-label={`${item.category} 的子分類`}
            >
              {item.children.map((child) => (
                <li key={child.category}>
                  <span className="fin-bar-row">
                    <span className="fin-bar-label">{child.category}</span>
                    <span className="fin-bar-track">
                      <span
                        style={{ width: `${(child.amount / max) * 100}%` }}
                      />
                    </span>
                    <span className="fin-bar-value">
                      {chartMoney(child.amount, currency)}
                    </span>
                  </span>
                </li>
              ))}
              {item.amount >
                item.children.reduce((sum, child) => sum + child.amount, 0) && (
                <li>
                  <span className="fin-bar-row">
                    <span className="fin-bar-label fin-muted">
                      （未分子分類）
                    </span>
                    <span className="fin-bar-track" />
                    <span className="fin-bar-value">
                      {chartMoney(
                        item.amount -
                          item.children.reduce(
                            (sum, child) => sum + child.amount,
                            0
                          ),
                        currency
                      )}
                    </span>
                  </span>
                </li>
              )}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Net worth at each month end, with assets and liabilities. */
export function NetWorthChart({
  report,
}: {
  report: Pick<FinanceReport, 'netWorth' | 'currency'>;
}) {
  const points = report.netWorth;
  if (!points.length) return null;
  const values = points.flatMap((p) => [p.net, p.assets, p.liabilities]);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const width = 600;
  const height = 180;
  const x = (i: number) =>
    points.length === 1 ? width / 2 : (i / (points.length - 1)) * width;
  const y = (value: number) => height - ((value - min) / range) * height;
  const line = (key: 'net' | 'assets' | 'liabilities') =>
    points
      .map((p, i) => `${x(i).toFixed(1)},${y(p[key]).toFixed(1)}`)
      .join(' ');
  const last = points[points.length - 1];
  const first = points[0];
  return (
    <figure className="fin-chart" aria-label="淨資產">
      <div className="fin-networth-numbers">
        <div>
          <span>淨資產（{last.month}）</span>
          <strong>{chartMoney(last.net, report.currency)}</strong>
          <small className={last.net - first.net < 0 ? 'fin-out' : 'fin-in'}>
            {last.net - first.net >= 0 ? '+' : ''}
            {chartMoney(last.net - first.net, report.currency)}（自{' '}
            {first.month}）
          </small>
        </div>
        <div>
          <span>資產</span>
          <strong>{chartMoney(last.assets, report.currency)}</strong>
        </div>
        <div>
          <span>負債</span>
          <strong className={last.liabilities < 0 ? 'fin-out' : ''}>
            {chartMoney(last.liabilities, report.currency)}
          </strong>
        </div>
      </div>
      <svg
        viewBox={`-8 -8 ${width + 16} ${height + 16}`}
        role="img"
        aria-label={`淨資產變化：${first.month} ${chartMoney(first.net, report.currency)} 到 ${last.month} ${chartMoney(last.net, report.currency)}`}
        preserveAspectRatio="none"
      >
        <line className="fin-zero" x1={0} x2={width} y1={y(0)} y2={y(0)} />
        <polyline className="assets" points={line('assets')} />
        <polyline className="liabilities" points={line('liabilities')} />
        <polyline className="net" points={line('net')} />
      </svg>
      <figcaption>
        <span className="fin-legend net">淨資產</span>
        <span className="fin-legend assets">資產</span>
        <span className="fin-legend liabilities">負債</span>
        <span className="fin-muted">
          {first.month} – {last.month}
        </span>
      </figcaption>
    </figure>
  );
}

/** Rows → CSV text (with a BOM so spreadsheets read UTF-8). */
export function reportCsv(rows: (string | number)[][]) {
  const cell = (value: string | number) => {
    const text = String(value);
    return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return `﻿${rows.map((row) => row.map(cell).join(',')).join('\r\n')}\r\n`;
}
