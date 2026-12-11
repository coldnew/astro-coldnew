import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { dayText, money } from '../finance-app-model';
import { monthTotals, monthWeeks } from './bill-calendar';
import type { Shared } from './finance-types';
import { shiftMonth } from './month';
import type { Occurrence } from './schedules';
import { message } from './use-finance';

type CalendarItem = Omit<Occurrence, 'status'> & {
  status: Occurrence['status'] | 'paid' | 'skipped';
  transactionId: string;
};
const STATUS: Record<CalendarItem['status'], string> = {
  paid: '已付',
  skipped: '已略過',
  overdue: '已逾期',
  due: '今天到期',
  upcoming: '未到期',
};
const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

/** A month of bills and income: what was paid, skipped, and is still due. */
export function BillCalendar({
  call,
  version,
  onError,
}: Pick<Shared, 'call' | 'version' | 'onError'>) {
  const today = dayText(new Date());
  const [month, setMonth] = useState(today.slice(0, 7));
  const [items, setItems] = useState<CalendarItem[] | null>(null);
  const [selected, setSelected] = useState(today);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    let live = true;
    call<{ occurrences: CalendarItem[] }>('/schedules/calendar', undefined, {
      month,
    })
      .then((data) => live && setItems(data.occurrences))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, version, month]);
  const go = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    setSelected(next === today.slice(0, 7) ? today : `${next}-01`);
  };
  const [year, number] = month.split('-').map(Number);
  const title = `${year} 年 ${number} 月`;
  const on = (day: string) => items?.filter((item) => item.date === day) ?? [];
  const picked = on(selected);
  const label = (item: CalendarItem) => item.payee || item.category || '轉帳';
  const signed = (item: CalendarItem) =>
    money(item.kind === 'expense' ? -item.amount : item.amount, item.currency);
  return (
    <section className="fin-calendar" aria-labelledby="fin-calendar-title">
      <div className="fin-section-head">
        <h2 id="fin-calendar-title">帳單月曆</h2>
        <div className="fin-calendar-nav">
          <button type="button" aria-label="上一個月" onClick={() => go(-1)}>
            <ChevronLeft size={15} aria-hidden="true" />
          </button>
          <strong aria-live="polite">{title}</strong>
          <button type="button" aria-label="下一個月" onClick={() => go(1)}>
            <ChevronRight size={15} aria-hidden="true" />
          </button>
        </div>
      </div>
      {items && (
        <ul className="fin-calendar-totals" aria-label={`${title}合計`}>
          {monthTotals(items).map((row) => (
            <li key={row.currency}>
              應付 {money(row.bills, row.currency)}
              <small>
                已付 {money(row.paid, row.currency)} · 未付{' '}
                <span className={row.open ? 'fin-out' : ''}>
                  {money(row.open, row.currency)}
                </span>
                {row.income
                  ? ` · 預計收入 ${money(row.income, row.currency)}`
                  : ''}
              </small>
            </li>
          ))}
        </ul>
      )}
      <table className="fin-calendar-grid">
        <caption className="fin-visually-hidden">{title}帳單</caption>
        <thead>
          <tr>
            {WEEKDAYS.map((day) => (
              <th key={day} scope="col">
                {day}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {monthWeeks(month).map((week) => (
            <tr key={week.find(Boolean)}>
              {week.map((day, index) => {
                if (!day)
                  // biome-ignore lint/suspicious/noArrayIndexKey: blank cells have no other identity
                  return <td key={index} className="fin-calendar-blank" />;
                const dayItems = on(day);
                return (
                  <td key={day}>
                    <button
                      type="button"
                      aria-pressed={selected === day}
                      aria-label={`${Number(day.slice(8))} 日${dayItems.length ? `，${dayItems.length} 筆` : ''}`}
                      className={day === today ? 'today' : undefined}
                      onClick={() => setSelected(day)}
                    >
                      <span className="fin-calendar-day">
                        {Number(day.slice(8))}
                      </span>
                      {dayItems.slice(0, 3).map((item) => (
                        <span
                          key={item.scheduleId}
                          className={`fin-calendar-chip ${item.status} ${item.kind}`}
                        >
                          {label(item)}
                        </span>
                      ))}
                      {dayItems.length > 3 && (
                        <span className="fin-calendar-more">
                          +{dayItems.length - 3}
                        </span>
                      )}
                    </button>
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="fin-calendar-day-list" aria-live="polite">
        <h3>
          {Number(selected.slice(5, 7))} 月 {Number(selected.slice(8))} 日
        </h3>
        {picked.length ? (
          <ul className="fin-recent" aria-label={`${selected} 的帳單`}>
            {picked.map((item) => (
              <li key={item.scheduleId}>
                <span>
                  <strong>{label(item)}</strong>
                  <small className={item.status === 'overdue' ? 'fin-out' : ''}>
                    {STATUS[item.status]}
                    {item.category && item.payee ? ` · ${item.category}` : ''}
                  </small>
                </span>
                <span
                  className={
                    item.status === 'skipped'
                      ? 'fin-muted fin-strike'
                      : item.kind === 'income'
                        ? 'fin-in'
                        : ''
                  }
                >
                  {signed(item)}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="fin-muted">這天沒有帳單。</p>
        )}
      </div>
    </section>
  );
}
