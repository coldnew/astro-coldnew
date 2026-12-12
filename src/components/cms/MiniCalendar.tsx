import { ChevronLeft, ChevronRight } from 'lucide-react';
import { dayString } from '../../lib/date-mention';

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const pad = (value: number) => String(value).padStart(2, '0');

/**
 * Days of a `YYYY-MM` month as a grid whose weeks start on `weekStart`
 * (0 = Sunday, 1 = Monday); blanks are ''.
 */
export function monthGrid(month: string, weekStart: 0 | 1 = 0) {
  const [year, index] = month.split('-').map(Number);
  const first = (new Date(year, index - 1, 1).getDay() - weekStart + 7) % 7;
  const days = new Date(year, index, 0).getDate();
  const cells = [
    ...Array<string>(first).fill(''),
    ...Array.from({ length: days }, (_, day) => `${month}-${pad(day + 1)}`),
  ];
  while (cells.length % 7) cells.push('');
  return cells;
}

export function shiftMonth(month: string, delta: number) {
  const [year, index] = month.split('-').map(Number);
  const date = new Date(year, index - 1 + delta, 1);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
}

/** Sidebar month view: days with a daily note are marked; a click opens that day. */
export function MiniCalendar({
  month,
  days,
  selected,
  onMonth,
  onPick,
  weekStart = 0,
}: {
  weekStart?: 0 | 1;
  month: string;
  days: Set<string>;
  selected?: string;
  onMonth: (month: string) => void;
  onPick: (day: string) => void;
}) {
  const today = dayString(new Date());
  const [year, index] = month.split('-').map(Number);
  return (
    <div className="cms-mini-calendar" role="group" aria-label="每日筆記日曆">
      <div className="cms-mini-calendar-head">
        <button
          type="button"
          aria-label="上個月"
          onClick={() => onMonth(shiftMonth(month, -1))}
        >
          <ChevronLeft size={14} aria-hidden="true" />
        </button>
        <span>
          {year} 年 {index} 月
        </span>
        <button
          type="button"
          aria-label="下個月"
          onClick={() => onMonth(shiftMonth(month, 1))}
        >
          <ChevronRight size={14} aria-hidden="true" />
        </button>
      </div>
      <div className="cms-mini-calendar-grid">
        {[...WEEKDAYS.slice(weekStart), ...WEEKDAYS.slice(0, weekStart)].map(
          (day) => (
            <span key={day} className="weekday" aria-hidden="true">
              {day}
            </span>
          )
        )}
        {monthGrid(month, weekStart).map((day, cell) =>
          day ? (
            <button
              key={day}
              type="button"
              aria-label={`${day}${days.has(day) ? '（有筆記）' : ''}`}
              aria-current={day === today ? 'date' : undefined}
              aria-pressed={day === selected}
              className={days.has(day) ? 'has-note' : undefined}
              onClick={() => onPick(day)}
            >
              {Number(day.slice(8))}
            </button>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: blank cells have no identity
            <span key={`blank-${cell}`} />
          )
        )}
      </div>
    </div>
  );
}
