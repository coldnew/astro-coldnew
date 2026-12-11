import { useEffect, useState } from 'react';
import { money } from '../finance-app-model';
import type { Shared } from './finance-types';
import {
  allocation,
  type HoldingValue,
  type PerformancePoint,
  performanceSeries,
} from './portfolio';
import { message } from './use-finance';

const RANGES = [12, 36, 60] as const;
const percent = (part: number, whole: number) =>
  whole ? `${part >= 0 ? '+' : ''}${((part / whole) * 100).toFixed(1)}%` : '';

/** Portfolio value against cost over time, and how it is split up. */
export function PortfolioSections({
  call,
  version,
  onError,
  accountId,
  holdings,
  accountName,
}: Pick<Shared, 'call' | 'version' | 'onError'> & {
  accountId: string;
  holdings: HoldingValue[];
  accountName: (id: string) => string;
}) {
  const [months, setMonths] = useState<(typeof RANGES)[number]>(12);
  const [points, setPoints] = useState<PerformancePoint[]>([]);
  const [by, setBy] = useState<'holding' | 'account'>('holding');
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    let live = true;
    call<{ points: PerformancePoint[] }>(
      '/investments/performance',
      undefined,
      { months: String(months), ...(accountId ? { accountId } : {}) }
    )
      .then((data) => live && setPoints(data.points))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, version, months, accountId]);
  const currencies = [
    ...new Set(points.flatMap((p) => p.currencies.map((c) => c.currency))),
  ].sort();
  const split = allocation(holdings, by, accountName);
  return (
    <>
      <section
        className="fin-portfolio"
        aria-labelledby="fin-performance-title"
      >
        <div className="fin-section-head">
          <h2 id="fin-performance-title">投資表現</h2>
          <div className="fin-kinds" role="radiogroup" aria-label="表現期間">
            {RANGES.map((value) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={months === value}
                onClick={() => setMonths(value)}
              >
                {value / 12} 年
              </button>
            ))}
          </div>
        </div>
        {currencies.map((currency) => (
          <PerformanceChart
            key={currency}
            currency={currency}
            points={points}
          />
        ))}
      </section>
      {split.length > 0 && (
        <section
          className="fin-portfolio"
          aria-labelledby="fin-allocation-title"
        >
          <div className="fin-section-head">
            <h2 id="fin-allocation-title">資產配置</h2>
            <div className="fin-kinds" role="radiogroup" aria-label="配置方式">
              {(
                [
                  ['holding', '依持股'],
                  ['account', '依帳戶'],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={by === value}
                  onClick={() => setBy(value)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          {split.map((group) => (
            <div key={group.currency}>
              {split.length > 1 && (
                <h3 className="fin-allocation-currency">
                  {group.currency} · {money(group.total, group.currency)}
                </h3>
              )}
              <ul
                className="fin-bars"
                aria-label={`${group.currency} 資產配置`}
              >
                {group.slices.map((slice) => (
                  <li key={slice.key}>
                    <span className="fin-bar-row">
                      <span className="fin-bar-label">{slice.label}</span>
                      <span className="fin-bar-track">
                        <span style={{ width: `${slice.share * 100}%` }} />
                      </span>
                      <span className="fin-bar-value">
                        {(slice.share * 100).toFixed(1)}% ·{' '}
                        {money(slice.value, group.currency)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

function PerformanceChart({
  currency,
  points,
}: {
  currency: string;
  points: PerformancePoint[];
}) {
  const { rows, startGain, endGain } = performanceSeries(points, currency);
  if (!rows.length) return null;
  const last = rows[rows.length - 1];
  const values = rows.flatMap((row) => [row.value, row.cost]);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const width = 600;
  const height = 160;
  const x = (i: number) =>
    rows.length === 1 ? width / 2 : (i / (rows.length - 1)) * width;
  const y = (value: number) => height - ((value - min) / range) * height;
  const line = (key: 'value' | 'cost') =>
    rows
      .map((row, i) => `${x(i).toFixed(1)},${y(row[key]).toFixed(1)}`)
      .join(' ');
  const unrealized = last.value - last.cost;
  return (
    <figure className="fin-chart" aria-label={`投資表現（${currency}）`}>
      <div className="fin-networth-numbers">
        <div>
          <span>市值（{currency}）</span>
          <strong>{money(last.value, currency)}</strong>
          <small>成本 {money(last.cost, currency)}</small>
        </div>
        <div>
          <span>未實現損益</span>
          <strong className={unrealized < 0 ? 'fin-out' : 'fin-in'}>
            {money(unrealized, currency)}
          </strong>
          <small>{percent(unrealized, last.cost)}</small>
        </div>
        <div>
          <span>期間總損益</span>
          <strong className={endGain - startGain < 0 ? 'fin-out' : 'fin-in'}>
            {endGain - startGain >= 0 ? '+' : ''}
            {money(endGain - startGain, currency)}
          </strong>
          <small>含已實現與股利，自 {rows[0].date}</small>
        </div>
      </div>
      <svg
        viewBox={`-8 -8 ${width + 16} ${height + 16}`}
        role="img"
        aria-label={`市值：${rows[0].date} ${money(rows[0].value, currency)} 到 ${last.date} ${money(last.value, currency)}；成本 ${money(last.cost, currency)}`}
        preserveAspectRatio="none"
      >
        <line className="fin-zero" x1={0} x2={width} y1={y(0)} y2={y(0)} />
        <polyline className="assets fin-cost-line" points={line('cost')} />
        <polyline className="net" points={line('value')} />
      </svg>
      <figcaption>
        <span className="fin-legend net">市值</span>
        <span className="fin-legend assets">成本</span>
        <span className="fin-muted">
          {rows[0].date} – {last.date}（每月月底，最後一點為今天）
        </span>
      </figcaption>
    </figure>
  );
}
