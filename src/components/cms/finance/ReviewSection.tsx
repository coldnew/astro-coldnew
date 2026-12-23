import { useEffect, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { shiftMonth } from './month';
import { message } from './use-finance';

type Payee = { payee: string; amount: number; count: number };
type Review = {
  period: 'month' | 'year';
  at: string;
  total: number;
  previous: number;
  income: number;
  categories: {
    category: string;
    amount: number;
    share: number;
    previous: number;
  }[];
  checks: {
    kind: 'unclear' | 'big' | 'tiny' | 'unused';
    category: string;
    message: string;
    payees: Payee[];
  }[];
};

const change = (now: number, before: number) =>
  before
    ? `${now >= before ? '▲' : '▼'} ${Math.abs(Math.round(((now - before) / before) * 100))}%`
    : '—';

/**
 * 回顧 (FIN-REV01): a month or a year of spending against the period
 * before, and 分類健檢 — what the categories say about where money went.
 */
export function ReviewSection({
  call,
  version,
  onError,
  currency,
  onSaved,
  onOpenPage,
}: Pick<Shared, 'call' | 'version' | 'onError' | 'onSaved'> & {
  currency: string;
  /** Opens a saved review note; without it there is no 存成筆記. */
  onOpenPage?: (path: string) => void;
}) {
  const thisMonth = dayText(new Date()).slice(0, 7);
  const [period, setPeriod] = useState<'month' | 'year'>('month');
  const [month, setMonth] = useState(shiftMonth(thisMonth, -1));
  const [year, setYear] = useState(String(Number(thisMonth.slice(0, 4))));
  const [review, setReview] = useState<Review>();
  const at = period === 'month' ? month : year;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    if (!at) return;
    let live = true;
    call<Review>('/review', undefined, { period, at, currency })
      .then((data) => live && setReview(data))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, period, at, currency, version]);
  const years = Array.from({ length: 6 }, (_, i) =>
    String(Number(thisMonth.slice(0, 4)) - i)
  );
  const label = period === 'month' ? '上個月' : '去年';
  return (
    <section className="fin-review" aria-labelledby="fin-review-title">
      <h2 id="fin-review-title">回顧</h2>
      <div className="fin-filters">
        <select
          aria-label="回顧期間"
          value={period}
          onChange={(event) =>
            setPeriod(event.target.value as 'month' | 'year')
          }
        >
          <option value="month">每月</option>
          <option value="year">每年</option>
        </select>
        {period === 'month' ? (
          <input
            type="month"
            aria-label="回顧月份"
            value={month}
            max={thisMonth}
            onChange={(event) => setMonth(event.target.value)}
          />
        ) : (
          <select
            aria-label="回顧年份"
            value={year}
            onChange={(event) => setYear(event.target.value)}
          >
            {years.map((item) => (
              <option key={item} value={item}>
                {item} 年
              </option>
            ))}
          </select>
        )}
        {onOpenPage && (
          <button
            type="button"
            onClick={async () => {
              try {
                const { path, created } = await call<{
                  path: string;
                  created: boolean;
                }>('/review/note', { period, at, currency });
                onSaved(created ? '已存成私人筆記' : '這段期間已有回顧筆記');
                onOpenPage(path);
              } catch (reason) {
                onError(message(reason));
              }
            }}
          >
            存成筆記
          </button>
        )}
      </div>
      {review && (
        <>
          <p className="fin-review-total">
            支出 <strong>{money(review.total, currency)}</strong>
            <small>
              {label} {money(review.previous, currency)} ·{' '}
              {change(review.total, review.previous)} · 收入{' '}
              {money(review.income, currency)}
            </small>
          </p>
          {review.categories.length > 0 ? (
            <ul className="fin-review-list" aria-label="各分類支出">
              {review.categories.map((item) => (
                <li key={item.category}>
                  <span>{item.category}</span>
                  <meter
                    min={0}
                    max={100}
                    value={item.share}
                    aria-hidden="true"
                  />
                  <span>{item.share}%</span>
                  <span>{money(item.amount, currency)}</span>
                  <small>{change(item.amount, item.previous)}</small>
                </li>
              ))}
            </ul>
          ) : (
            <p className="fin-muted">這段期間沒有支出。</p>
          )}
          <h3>分類健檢</h3>
          {review.checks.length ? (
            <ul className="fin-review-checks" aria-label="分類健檢">
              {review.checks.map((item) => (
                <li key={`${item.kind}:${item.category}`} data-kind={item.kind}>
                  <p>{item.message}</p>
                  {item.payees.length > 0 && (
                    <small>
                      {item.payees
                        .map(
                          (payee) =>
                            `${payee.payee} ${money(payee.amount, currency)}（${payee.count} 筆）`
                        )
                        .join('、')}
                    </small>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <p className="fin-muted">
              {review.total
                ? '分類看起來清楚：沒有過大、模糊或多餘的分類。'
                : '有支出後才會檢查分類。'}
              {period === 'month' &&
                ' 一年用不到的分類，請切換到「每年」查看。'}
            </p>
          )}
        </>
      )}
    </section>
  );
}
