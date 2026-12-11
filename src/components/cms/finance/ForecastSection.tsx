import { useEffect, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { type CurrencyForecast, forecastBalances } from './forecast';
import type { Occurrence } from './schedules';

const RANGES = [30, 90, 180] as const;

/**
 * Cash-flow forecast: where balances are heading once scheduled bills,
 * income and transfers happen, and which accounts would run short.
 */
export function ForecastSection(
  props: Pick<Shared, 'overview' | 'call' | 'version'> & {
    onShowBills: () => void;
    onShowAccount: (id: string) => void;
  }
) {
  const { overview, call, version } = props;
  const [days, setDays] = useState<(typeof RANGES)[number]>(30);
  const [due, setDue] = useState<Occurrence[] | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<{ upcoming: Occurrence[] }>('/schedules', undefined, {
      days: String(days),
    })
      .then((data) => setDue(data.upcoming))
      .catch(() => setDue([]));
  }, [call, version, days]);
  if (!due) return null;
  const from = dayText(new Date());
  const result = forecastBalances(overview.accounts, due, { from, days });
  const name = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  return (
    <section className="fin-forecast" aria-labelledby="fin-forecast-title">
      <div className="fin-section-head">
        <h2 id="fin-forecast-title">現金流預測</h2>
        <div className="fin-kinds" role="radiogroup" aria-label="預測期間">
          {RANGES.map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={days === value}
              onClick={() => setDays(value)}
            >
              {value} 天
            </button>
          ))}
        </div>
      </div>
      {result.counted === 0 ? (
        <p className="fin-muted">
          {days} 天內沒有排程的帳單或收入。
          <button
            type="button"
            className="fin-link"
            onClick={props.onShowBills}
          >
            新增帳單／排程
          </button>
          後，這裡會預測各帳戶的餘額。
        </p>
      ) : (
        <>
          {result.shortfalls.length > 0 && (
            <ul className="fin-shortfalls" aria-label="預計不足的帳戶">
              {result.shortfalls.map((item) => {
                const currency =
                  overview.accounts.find((a) => a.id === item.id)?.currency ??
                  overview.baseCurrency;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => props.onShowAccount(item.id)}
                    >
                      <strong>{name(item.id)}</strong> 預計在 {item.low.date}{' '}
                      降到{' '}
                      <span className="fin-out">
                        {money(item.low.balance, currency)}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {result.currencies.map((item) => (
            <ForecastChart key={item.currency} forecast={item} days={days} />
          ))}
          <p className="fin-muted fin-forecast-note">
            依 {result.counted}{' '}
            筆排程推算現金餘額（不含投資市值）；逾期未記的帳單算在今天。
          </p>
        </>
      )}
    </section>
  );
}

function ForecastChart({
  forecast,
  days,
}: {
  forecast: CurrencyForecast;
  days: number;
}) {
  const { points, currency, start, end, low } = forecast;
  if (!points.length) return null;
  const values = points.map((point) => point.balance);
  const max = Math.max(...values, 0);
  const min = Math.min(...values, 0);
  const range = max - min || 1;
  const width = 600;
  const height = 140;
  const x = (i: number) =>
    points.length === 1 ? width / 2 : (i / (points.length - 1)) * width;
  const y = (value: number) => height - ((value - min) / range) * height;
  // Balances change on due dates, so the line steps rather than slopes.
  const line = points
    .flatMap((point, i) => {
      const at = `${x(i).toFixed(1)},${y(point.balance).toFixed(1)}`;
      return i
        ? [`${x(i).toFixed(1)},${y(points[i - 1].balance).toFixed(1)}`, at]
        : [at];
    })
    .join(' ');
  const lowIndex = points.findIndex((point) => point.date === low.date);
  const last = points[points.length - 1];
  return (
    <figure className="fin-chart" aria-label={`現金流預測（${currency}）`}>
      <div className="fin-networth-numbers">
        <div>
          <span>目前現金（{currency}）</span>
          <strong>{money(start, currency)}</strong>
        </div>
        <div>
          <span>
            {days} 天後（{last.date}）
          </span>
          <strong className={end < 0 ? 'fin-out' : ''}>
            {money(end, currency)}
          </strong>
          <small className={end - start < 0 ? 'fin-out' : 'fin-in'}>
            {end - start >= 0 ? '+' : ''}
            {money(end - start, currency)}
          </small>
        </div>
        <div>
          <span>最低點</span>
          <strong className={low.balance < 0 ? 'fin-out' : ''}>
            {money(low.balance, currency)}
          </strong>
          <small>{low.date}</small>
        </div>
      </div>
      <svg
        viewBox={`-8 -8 ${width + 16} ${height + 16}`}
        role="img"
        aria-label={`預測現金：${points[0].date} ${money(start, currency)}，最低 ${low.date} ${money(low.balance, currency)}，${last.date} ${money(end, currency)}`}
        preserveAspectRatio="none"
      >
        <line className="fin-zero" x1={0} x2={width} y1={y(0)} y2={y(0)} />
        <polyline className="net" points={line} />
        {lowIndex >= 0 && (
          <circle
            className="fin-forecast-low"
            cx={x(lowIndex)}
            cy={y(low.balance)}
            r={4}
          />
        )}
      </svg>
    </figure>
  );
}
