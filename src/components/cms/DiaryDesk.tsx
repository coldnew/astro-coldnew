import { ChevronLeft, ChevronRight, Search, Star } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { dayString } from '../../lib/date-mention';
import {
  DiaryCalendar,
  type DiaryEntry,
  DiaryYearGrid,
  diaryCover,
  diaryExcerpt,
  diaryText,
  monthGrid,
  timedBlocks,
} from './DiaryApp';
import { fetchJson } from './request-utils';

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
const noon = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};
const addDays = (day: string, by: number) => {
  const date = noon(day);
  date.setDate(date.getDate() + by);
  return dayString(date);
};
const weekday = (day: string) => WEEKDAY[noon(day).getDay()];
const mmdd = (day: string) => `${day.slice(5, 7)}.${day.slice(8)}`;

/** Monday to Sunday of the week holding `day`. */
export function weekDays(day: string) {
  const monday = addDays(day, -((noon(day).getDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}

/** The same month and day in `year`; none for 2/29 in a common year. */
export function sameDate(day: string, year: number) {
  const moved = `${year}${day.slice(4)}`;
  return dayString(noon(moved)) === moved ? moved : undefined;
}

/**
 * The desk's seven columns: the week holding `focus`'s date in `today`'s
 * year, so choosing a square in an earlier year keeps the columns still.
 */
export function deskColumns(focus: string, today: string) {
  return weekDays(sameDate(focus, Number(today.slice(0, 4))) ?? focus);
}

/** The days a year's row shows under the columns. */
export const rowDays = (columns: string[], year: number) =>
  columns.flatMap((day) => sameDate(day, year) ?? []);

/** ISO week number, as calendars print it. */
export function weekNumber(day: string) {
  const date = noon(day);
  date.setDate(date.getDate() + 3 - ((date.getDay() + 6) % 7));
  const first = new Date(date.getFullYear(), 0, 4, 12);
  return (
    1 +
    Math.round(
      ((date.getTime() - first.getTime()) / 86400000 -
        3 +
        ((first.getDay() + 6) % 7)) /
        7
    )
  );
}

/** This year's written days, days so far, earliest year and every entry. */
export function diaryProgress(days: string[], today: string) {
  const year = today.slice(0, 4);
  const elapsed =
    Math.round(
      (noon(today).getTime() - noon(`${year}-01-01`).getTime()) / 86400000
    ) + 1;
  return {
    written: days.filter((day) => day.startsWith(year) && day <= today).length,
    elapsed,
    earliest: days.length ? [...days].sort()[0].slice(0, 4) : year,
    total: days.length,
  };
}

const LEADING_TIME = /^([01]?\d|2[0-3]):[0-5]\d\s+/;

/** The first written time (「22:05 …」) in an entry, if any. */
export function entryTime(entry: DiaryEntry) {
  return timedBlocks(diaryText(entry.markdown)).find((block) => block.time)
    ?.time;
}

/** 左欄: the month with written days dotted, the chosen week marked. */
export function DiaryMiniCalendar({
  days,
  focus,
  onFocus,
  onSearch,
  onHighlights,
}: {
  days: string[];
  focus: string;
  onFocus: (day: string) => void;
  onSearch: () => void;
  onHighlights: () => void;
}) {
  const today = dayString(new Date());
  const [month, setMonth] = useState(focus.slice(0, 7));
  useEffect(() => setMonth(focus.slice(0, 7)), [focus]);
  const written = new Set(days);
  const week = new Set(
    rowDays(deskColumns(focus, today), Number(focus.slice(0, 4)))
  );
  const shift = (by: number) => {
    const date = noon(`${month}-01`);
    date.setMonth(date.getMonth() + by);
    setMonth(dayString(date).slice(0, 7));
  };
  const cells = monthGrid(month);
  const progress = diaryProgress(days, today);
  return (
    <div className="diary-mini">
      <div className="diary-mini-head">
        <button type="button" aria-label="上個月" onClick={() => shift(-1)}>
          <ChevronLeft size={16} aria-hidden="true" />
        </button>
        <h2>
          {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
        </h2>
        <button type="button" aria-label="下個月" onClick={() => shift(1)}>
          <ChevronRight size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="diary-mini-grid" role="grid" aria-label="選擇日期">
        {['一', '二', '三', '四', '五', '六', '日'].map((label) => (
          <span key={label} className="diary-mini-label" aria-hidden="true">
            {label}
          </span>
        ))}
        {Array.from({ length: cells.length / 7 }, (_, row) => {
          const rowDays = cells.slice(row * 7, row * 7 + 7);
          const inWeek = rowDays.some((day) => week.has(day));
          return rowDays.map((day, i) =>
            day ? (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: a grid slot
                key={i + row * 7}
                type="button"
                className="diary-mini-day"
                data-week={inWeek || undefined}
                data-today={day === today || undefined}
                data-future={day > today || undefined}
                aria-current={day === focus ? 'date' : undefined}
                aria-label={`${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日${written.has(day) ? '，有日記' : ''}`}
                onClick={() => onFocus(day)}
              >
                {Number(day.slice(8))}
                {written.has(day) && <i aria-hidden="true" />}
              </button>
            ) : (
              <span
                // biome-ignore lint/suspicious/noArrayIndexKey: a grid slot
                key={i + row * 7}
                data-week={inWeek || undefined}
              />
            )
          );
        })}
      </div>
      <button
        type="button"
        className="diary-mini-today"
        onClick={() => onFocus(today)}
      >
        回到今天 {mmdd(today)}
      </button>
      <dl className="diary-mini-stats">
        <div>
          <dt>今年寫過的日子</dt>
          <dd>
            {progress.written} / {progress.elapsed}
          </dd>
        </div>
        <div>
          <dt>最早的年份</dt>
          <dd>{progress.earliest}</dd>
        </div>
        <div>
          <dt>日記總數</dt>
          <dd>{progress.total}</dd>
        </div>
      </dl>
      <div className="diary-mini-links">
        <button type="button" onClick={onHighlights}>
          <Star size={15} aria-hidden="true" /> 精選
        </button>
        <button type="button" onClick={onSearch}>
          <Search size={15} aria-hidden="true" /> 搜尋
        </button>
      </div>
    </div>
  );
}

type DeskMode = 'log' | 'week' | 'month' | 'years';

/**
 * 日記 on a wide screen: the chosen week in every year (one row per year)
 * beside that week's days. Selecting a square fills the right column;
 * 打開這一天 opens the reader.
 */
export function DiaryDesk({
  workspaceId,
  days,
  focus,
  onFocus,
  onOpenDay,
  stories,
  log,
  chat,
  refreshKey,
}: {
  workspaceId: string;
  /** Written days; a change re-reads the entries. */
  days: string[];
  /** 記錄: the day cards; `toMonth` is where 補寫錯過的日子 goes. */
  log?: (toMonth: () => void) => ReactNode;
  /** Today's message bar, in the right column when today is chosen. */
  chat?: ReactNode;
  /** Bumped after a chat message, to re-read today. */
  refreshKey?: unknown;
  focus: string;
  onFocus: (day: string) => void;
  onOpenDay: (day: string) => void;
  /** 限動 circles above the views; the right column is the review. */
  stories: ReactNode;
}) {
  const today = dayString(new Date());
  const [mode, setMode] = useState<DeskMode>(log ? 'log' : 'week');
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  const refresh = `${days.join()}:${String(refreshKey)}`;
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh re-reads after a save.
  useEffect(() => {
    let live = true;
    fetchJson<{ entries: DiaryEntry[] }>(
      `/api/workspace/daily/range?workspace=${encodeURIComponent(workspaceId)}&from=1000-01-01&to=${today}`
    )
      .then((data) => live && setEntries(data.entries))
      .catch(() => live && setEntries([]));
    return () => {
      live = false;
    };
  }, [workspaceId, today, refresh]);
  const byDay = new Map(entries.map((entry) => [entry.day, entry]));
  const week = deskColumns(focus, today);
  const year = Number(focus.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  const earliest = Math.min(
    year,
    ...entries.map((entry) => Number(entry.day.slice(0, 4)))
  );
  const years = Array.from(
    { length: thisYear - earliest + 1 },
    (_, i) => thisYear - i
  );
  const focusRow = rowDays(week, year);
  const shown = focusRow.flatMap((day) => byDay.get(day) ?? []);
  const chars = shown.reduce(
    (sum, entry) => sum + diaryText(entry.markdown).replace(/\s/g, '').length,
    0
  );
  const latest = shown.map(entryTime).filter(Boolean).sort().at(-1);
  const elapsed = focusRow.filter((day) => day <= today).length;
  return (
    <section className="diary-desk" data-mode={mode} aria-label="日記">
      <div className="diary-desk-main">
        {stories}
        <div className="diary-desk-modes" role="tablist" aria-label="檢視">
          {(
            [
              ...(log ? ([['log', '記錄']] as const) : []),
              ['week', '週'],
              ['month', '月'],
              ['years', '歷年'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={mode === key}
              onClick={() => setMode(key)}
            >
              {label}
            </button>
          ))}
        </div>
        {mode === 'log' && log ? (
          log(() => setMode('month'))
        ) : mode === 'month' ? (
          <DiaryCalendar workspaceId={workspaceId} onOpenDay={onOpenDay} />
        ) : mode === 'years' ? (
          <DiaryYearGrid
            days={entries.map((entry) => entry.day)}
            onPick={(day) => {
              onFocus(day);
              setMode('week');
            }}
          />
        ) : (
          <>
            <header className="diary-desk-head">
              <p className="diary-desk-kicker">
                第 {weekNumber(week[0])} 週 · {year} 年
              </p>
              <div className="diary-desk-title">
                <h1>
                  {mmdd(week[0])}–{mmdd(week[6])}
                </h1>
                <button
                  type="button"
                  aria-label="上一週"
                  onClick={() => onFocus(addDays(focus, -7))}
                >
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="下一週"
                  disabled={week[6] >= today}
                  onClick={() => onFocus(addDays(focus, 7))}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </div>
              <dl className="diary-desk-stats">
                <div>
                  <dd>
                    {shown.length}
                    <small> / {elapsed || 7} 天</small>
                  </dd>
                  <dt>寫了</dt>
                </div>
                <div>
                  <dd>
                    {chars}
                    <small> 字</small>
                  </dd>
                  <dt>這一週</dt>
                </div>
                {latest && (
                  <div>
                    <dd>{latest}</dd>
                    <dt>最晚的一段</dt>
                  </div>
                )}
              </dl>
            </header>
            <div className="diary-desk-grid">
              <span aria-hidden="true" />
              {week.map((day) => (
                <span
                  key={day}
                  className="diary-desk-col"
                  data-today={day === today || undefined}
                >
                  {Number(day.slice(8))}
                  <small>週{weekday(day)}</small>
                </span>
              ))}
              {years.map((row) => (
                <DeskRow
                  key={row}
                  year={row}
                  current={row === year}
                  week={week}
                  focus={focus}
                  today={today}
                  byDay={byDay}
                  onFocus={onFocus}
                  onOpenDay={onOpenDay}
                />
              ))}
            </div>
          </>
        )}
      </div>
      <DeskTimeline
        week={week}
        focus={focus}
        today={today}
        byDay={byDay}
        onFocus={onFocus}
        onOpenDay={onOpenDay}
        chat={focus === today ? chat : undefined}
      />
    </section>
  );
}

function DeskRow({
  year,
  current,
  week,
  focus,
  today,
  byDay,
  onFocus,
  onOpenDay,
}: {
  year: number;
  current: boolean;
  week: string[];
  focus: string;
  today: string;
  byDay: Map<string, DiaryEntry>;
  onFocus: (day: string) => void;
  onOpenDay: (day: string) => void;
}) {
  return (
    <>
      <span className="diary-desk-year" data-current={current || undefined}>
        {year}
      </span>
      {week.map((column) => {
        const day = sameDate(column, year);
        if (!day || day > today)
          return (
            <span
              key={column}
              className="diary-desk-cell"
              data-empty="future"
            />
          );
        const entry = byDay.get(day);
        const cover = entry && diaryCover(entry);
        return (
          <button
            key={column}
            type="button"
            className="diary-desk-cell"
            data-empty={entry ? undefined : 'none'}
            data-text={entry && !cover ? true : undefined}
            data-current={current || undefined}
            aria-current={day === focus ? 'date' : undefined}
            aria-label={`${day}${entry ? '' : '，沒有日記'}`}
            title={entry ? diaryExcerpt(entry.markdown).slice(0, 60) : day}
            onClick={() => (day === focus ? onOpenDay(day) : onFocus(day))}
          >
            {cover && <img src={cover} alt="" loading="lazy" />}
          </button>
        );
      })}
    </>
  );
}

function DeskTimeline({
  week,
  focus,
  today,
  byDay,
  onFocus,
  onOpenDay,
  chat,
}: {
  week: string[];
  focus: string;
  today: string;
  byDay: Map<string, DiaryEntry>;
  onFocus: (day: string) => void;
  onOpenDay: (day: string) => void;
  chat?: ReactNode;
}) {
  // The column follows the chosen square's year.
  const year = Number(focus.slice(0, 4));
  const shown = week.map((day) => sameDate(day, year));
  return (
    <aside className="diary-desk-side" aria-label="這一週">
      <h2>
        <b>{year}</b> {shown.find(Boolean)?.slice(5).replace('-', '.')}–
        {shown.filter(Boolean).at(-1)?.slice(5).replace('-', '.')}
      </h2>
      <ol>
        {shown.map((day, i) => {
          if (!day) return null;
          const entry = byDay.get(day);
          const cover = entry && diaryCover(entry);
          const time = entry && entryTime(entry);
          const text = entry
            ? diaryExcerpt(entry.markdown).replace(LEADING_TIME, '')
            : '';
          const on = day === focus;
          return (
            <li key={week[i]} data-on={on || undefined}>
              <button
                type="button"
                className="diary-desk-day"
                aria-current={on ? 'date' : undefined}
                disabled={day > today}
                onClick={() => onFocus(day)}
              >
                <span className="diary-desk-date">
                  <b>{Number(day.slice(8))}</b>
                  <small>週{weekday(day)}</small>
                </span>
                <span className="diary-desk-text">
                  {time && <time>{time}</time>}
                  {/* An empty day stays blank: only what was written shows. */}
                  {entry ? text || (cover ? '（照片）' : '') : ''}
                </span>
                {cover && <img src={cover} alt="" loading="lazy" />}
              </button>
              {on && day <= today && !(chat && day === today && !entry) && (
                <button
                  type="button"
                  className="diary-desk-open"
                  onClick={() => onOpenDay(day)}
                >
                  {entry
                    ? '打開這一天'
                    : day === today
                      ? '寫今天'
                      : '補寫這一天'}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {chat}
    </aside>
  );
}
