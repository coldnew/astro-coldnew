import {
  CalendarDays,
  CalendarPlus,
  ImagePlus,
  Plus,
  Search,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { dayString, isValidDay } from '../../lib/date-mention';
import { ChatMarkdown } from './ChatMarkdown';
import { noteImageUrl } from './page-context';
import { fetchJson } from './request-utils';
import '../../styles/diary.css';

/** One year's entry for a date, as `/api/workspace/daily/same-day` lists it. */
export type DiaryEntry = {
  day: string;
  path: string;
  id: string;
  markdown: string;
};

const noon = (day: string) => {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

/** 「12月24日 星期四 · 農曆冬月16日」 */
export function diaryDateLine(day: string) {
  const date = noon(day);
  const solar = new Intl.DateTimeFormat('zh-TW', {
    month: 'long',
    day: 'numeric',
  }).format(date);
  const weekday = new Intl.DateTimeFormat('zh-TW', { weekday: 'long' }).format(
    date
  );
  const lunar = new Intl.DateTimeFormat('zh-TW-u-ca-chinese', {
    month: 'long',
    day: 'numeric',
  }).format(date);
  return `${solar} ${weekday} · 農曆${lunar}`;
}

/**
 * The years shown for a date: every year from the first one written up to
 * the year before `day`, newest first, each with its entry when there is one.
 */
export function pastYears(day: string, entries: DiaryEntry[]) {
  const year = Number(day.slice(0, 4));
  const byYear = new Map(
    entries.map((entry) => [Number(entry.day.slice(0, 4)), entry])
  );
  const first = Math.min(year, ...byYear.keys());
  const years: { year: number; day: string; entry?: DiaryEntry }[] = [];
  for (let y = year - 1; y >= first; y--)
    years.push({ year: y, day: `${y}${day.slice(4)}`, entry: byYear.get(y) });
  return years;
}

const PHOTO =
  /<NoteImage\b[^>]*?\bsrc="([^"]+)"[^>]*>|!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g;

/** The photos in an entry, as URLs the app can show. */
export function diaryPhotos(markdown: string, path: string) {
  const urls = [...markdown.matchAll(PHOTO)]
    .map((match) => noteImageUrl(match[1] ?? match[2], path))
    .filter((url): url is string => Boolean(url));
  return [...new Set(urls)];
}

/** An entry's words without its photos, which show in their own strip. */
export function diaryText(markdown: string) {
  return (
    markdown
      .replace(PHOTO, '')
      .replace(/<\/?ImageCarousel\b[^>]*>/g, '')
      // An empty line the editor kept as a break.
      .replace(/^<br\s*\/?>$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

/** About 40 characters either side of the first match. */
export function searchSnippet(text: string, query: string) {
  const flat = text.replace(/\s+/g, ' ');
  const at = flat.toLowerCase().indexOf(query.trim().toLowerCase());
  if (at < 0) return flat.slice(0, 80);
  const start = Math.max(0, at - 40);
  return `${start ? '…' : ''}${flat.slice(start, at + query.length + 40)}${at + query.length + 40 < flat.length ? '…' : ''}`;
}

function DiaryPhotos({ entry }: { entry: DiaryEntry }) {
  const photos = diaryPhotos(entry.markdown, entry.path);
  if (!photos.length) return null;
  const year = entry.day.slice(0, 4);
  return (
    <div className="diary-photos">
      {photos.map((src, index) => (
        <img
          key={src}
          src={src}
          alt={`${year} 年的照片 ${index + 1}`}
          loading="lazy"
        />
      ))}
    </div>
  );
}

function DiaryEntryBody({
  entry,
  onOpenPage,
}: {
  entry: DiaryEntry;
  onOpenPage: (id: string) => void;
}) {
  const text = diaryText(entry.markdown);
  return (
    <>
      <DiaryPhotos entry={entry} />
      {text && <ChatMarkdown text={text} onOpenPage={onOpenPage} />}
    </>
  );
}

function useSameDay(workspaceId: string, monthDay: string, refresh: unknown) {
  const [entries, setEntries] = useState<DiaryEntry[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: refresh re-reads after a save.
  useEffect(() => {
    let live = true;
    fetchJson<{ entries: DiaryEntry[] }>(
      `/api/workspace/daily/same-day?workspace=${encodeURIComponent(workspaceId)}&date=${monthDay}`
    )
      .then((data) => live && setEntries(data.entries))
      .catch(() => live && setEntries([]));
    return () => {
      live = false;
    };
  }, [workspaceId, monthDay, refresh]);
  return entries;
}

/**
 * Above the day's editor: the same date in earlier years. A written year
 * opens read-only here; a missing year can be filled in.
 */
export function DiaryYears({
  workspaceId,
  day,
  refresh,
  onOpenDay,
  onOpenPage,
  onAddPhoto,
}: {
  workspaceId: string;
  day: string;
  refresh?: unknown;
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
  /** Pick photos for this day's entry; left out for a read-only page. */
  onAddPhoto?: () => void;
}) {
  const entries = useSameDay(workspaceId, day.slice(5), refresh);
  const years = pastYears(day, entries);
  const [open, setOpen] = useState<number>();
  // A different day closes the year that was open.
  const [openFor, setOpenFor] = useState(day);
  if (openFor !== day) {
    setOpenFor(day);
    setOpen(undefined);
  }
  const shown = years.find((item) => item.year === open);
  return (
    <section className="diary-years" aria-label="往年的這一天">
      <div className="diary-date-row">
        <p className="diary-date">{diaryDateLine(day)}</p>
        {onAddPhoto && (
          <button
            type="button"
            className="diary-add-photo"
            onClick={onAddPhoto}
          >
            <ImagePlus size={18} aria-hidden="true" />
            <span>加照片</span>
          </button>
        )}
      </div>
      {years.length > 0 && (
        <div className="diary-year-tabs">
          {years.map(({ year, day: other, entry }) => (
            <button
              key={year}
              type="button"
              className={entry ? 'written' : 'missing'}
              aria-pressed={open === year}
              aria-label={
                entry ? `${year} 年` : `${year} 年（沒寫，點一下補寫）`
              }
              onClick={() =>
                entry
                  ? setOpen(open === year ? undefined : year)
                  : onOpenDay(other)
              }
            >
              {year}
            </button>
          ))}
        </div>
      )}
      {shown?.entry && (
        <article className="diary-past" aria-label={`${shown.year} 年的這一天`}>
          <DiaryEntryBody entry={shown.entry} onOpenPage={onOpenPage} />
          <button type="button" onClick={() => onOpenDay(shown.day)}>
            編輯 {shown.year} 年
          </button>
        </article>
      )}
    </section>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);
const pad = (n: number) => String(n).padStart(2, '0');
/** Days in a month, counting 29 for February so 02-29 has a cell. */
const daysIn = (month: number) => new Date(2024, month, 0).getDate();

/**
 * 日記's home: a year of rings (darker = more years written on that date)
 * and 那年今日, today's date in earlier years.
 */
export function DiaryHome({
  workspaceId,
  onOpenDay,
  onOpenPage,
}: {
  workspaceId: string;
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
}) {
  const today = dayString(new Date());
  const [rings, setRings] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    fetchJson<{ rings: Record<string, number> }>(
      `/api/workspace/daily/rings?workspace=${encodeURIComponent(workspaceId)}`
    )
      .then((data) => live && setRings(data.rings))
      .catch(() => live && setRings({}));
    return () => {
      live = false;
    };
  }, [workspaceId]);
  const past = useSameDay(workspaceId, today.slice(5), undefined).filter(
    (entry) => entry.day !== today
  );
  const most = Math.max(1, ...Object.values(rings));
  const year = today.slice(0, 4);
  return (
    <div className="diary-home">
      <DiaryPickDay onOpenDay={onOpenDay} />
      <section aria-labelledby="diary-on-this-day">
        <h2 id="diary-on-this-day">那年今日</h2>
        {past.length === 0 ? (
          <p className="diary-muted">
            往年的今天還沒有日記，明年就會在這裡看到今天寫的。
          </p>
        ) : (
          past.map((entry) => (
            <article key={entry.day} className="diary-past">
              <h3>
                <button type="button" onClick={() => onOpenDay(entry.day)}>
                  {entry.day.slice(0, 4)} 年
                </button>
              </h3>
              <DiaryEntryBody entry={entry} onOpenPage={onOpenPage} />
            </article>
          ))
        )}
      </section>
      <section aria-labelledby="diary-rings">
        <h2 id="diary-rings">年輪</h2>
        <p className="diary-muted">
          每格是一年中的一天，寫過的年份越多顏色越深。
        </p>
        <div className="diary-months">
          {MONTHS.map((month) => (
            <div key={month} className="diary-month">
              <h3>{month} 月</h3>
              <div className="diary-days">
                {Array.from({ length: daysIn(month) }, (_, i) => {
                  const key = `${pad(month)}-${pad(i + 1)}`;
                  const count = rings[key] ?? 0;
                  return (
                    <button
                      key={key}
                      type="button"
                      className={key === today.slice(5) ? 'today' : undefined}
                      style={{ '--ring': count / most } as React.CSSProperties}
                      aria-label={`${month} 月 ${i + 1} 日：${count ? `寫過 ${count} 年` : '還沒寫'}`}
                      disabled={!isValidDay(`${year}-${key}`)}
                      onClick={() => onOpenDay(`${year}-${key}`)}
                    />
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/** 日記's search: every year's entries containing the words, by year. */
export function DiarySearch({
  workspaceId,
  onOpenDay,
}: {
  workspaceId: string;
  onOpenDay: (day: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ query: string; entries: DiaryEntry[] }>({
    query: '',
    entries: [],
  });
  useEffect(() => {
    const words = query.trim();
    if (!words) return;
    let live = true;
    const timer = setTimeout(() => {
      fetchJson<{ entries: DiaryEntry[] }>(
        `/api/workspace/daily/search?workspace=${encodeURIComponent(workspaceId)}&q=${encodeURIComponent(words)}`
      )
        .then(
          (data) => live && setFound({ query: words, entries: data.entries })
        )
        .catch(() => live && setFound({ query: words, entries: [] }));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [workspaceId, query]);
  const words = query.trim();
  const entries = words && found.query === words ? found.entries : [];
  const years = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const year = entry.day.slice(0, 4);
    years.set(year, [...(years.get(year) ?? []), entry]);
  }
  return (
    <div className="diary-home diary-search">
      <input
        type="search"
        aria-label="搜尋日記"
        placeholder="搜尋每一年的日記"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {words && found.query === words && entries.length === 0 && (
        <p className="diary-muted">沒有日記寫到「{words}」。</p>
      )}
      {[...years].map(([year, list]) => (
        <section key={year} aria-labelledby={`diary-search-${year}`}>
          <h2 id={`diary-search-${year}`}>
            {year} 年 <span className="diary-muted">{list.length} 天</span>
          </h2>
          <ul>
            {list.map((entry) => (
              <li key={entry.day}>
                <button type="button" onClick={() => onOpenDay(entry.day)}>
                  <strong>
                    {Number(entry.day.slice(5, 7))} 月{' '}
                    {Number(entry.day.slice(8))} 日
                  </strong>
                  <span>{searchSnippet(diaryText(entry.markdown), words)}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** 日記's tab bar: today's entry, the year of rings, and search. */
export function DiaryTabBar({
  onToday,
  onHome,
  onSearch,
  tab,
}: {
  onToday: () => void;
  onHome: () => void;
  onSearch: () => void;
  tab: 'today' | 'home' | 'search';
}) {
  return (
    <nav className="cms-tabbar" aria-label="日記">
      <button type="button" aria-pressed={tab === 'home'} onClick={onHome}>
        <CalendarDays size={22} aria-hidden="true" />
        <span>年輪</span>
      </button>
      {/* Writing today is the main action, raised in the middle as in 帳本. */}
      <button
        type="button"
        className="cms-tabbar-add"
        aria-pressed={tab === 'today'}
        onClick={onToday}
      >
        <Plus size={26} aria-hidden="true" />
        <span>今天</span>
      </button>
      <button type="button" aria-pressed={tab === 'search'} onClick={onSearch}>
        <Search size={22} aria-hidden="true" />
        <span>搜尋</span>
      </button>
    </nav>
  );
}

/** Days with an entry, newest first, grouped by year and month for 日記's sidebar. */
export function diaryMonths(days: string[]) {
  const groups: {
    year: string;
    months: { month: string; days: string[] }[];
  }[] = [];
  for (const day of [...new Set(days)].sort().reverse()) {
    const [year, month] = day.split('-');
    if (groups.at(-1)?.year !== year) groups.push({ year, months: [] });
    const { months } = groups.at(-1) as (typeof groups)[number];
    if (months.at(-1)?.month !== month) months.push({ month, days: [] });
    months.at(-1)?.days.push(day);
  }
  return groups;
}

const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];

/** 日記's own sidebar on wide screens: the tab bar's three places, then every day by month. */
export function DiarySidebar({
  days,
  current,
  tab,
  onToday,
  onHome,
  onSearch,
  onOpenDay,
}: {
  days: string[];
  current?: string;
  tab: 'today' | 'home' | 'search';
  onToday: () => void;
  onHome: () => void;
  onSearch: () => void;
  onOpenDay: (day: string) => void;
}) {
  const nav: [string, typeof Plus, () => void, boolean][] = [
    [
      '今天',
      Plus,
      onToday,
      tab === 'today' && current === dayString(new Date()),
    ],
    ['年輪', CalendarDays, onHome, tab === 'home'],
    ['搜尋', Search, onSearch, tab === 'search'],
  ];
  return (
    <>
      <nav className="cms-side-nav" aria-label="日記分頁">
        {nav.map(([label, Icon, run, on]) => (
          <button
            key={label}
            type="button"
            className="cms-home-nav"
            aria-current={on ? 'page' : undefined}
            onClick={run}
          >
            <Icon size={16} aria-hidden="true" /> {label}
          </button>
        ))}
        <DiaryPickDay onOpenDay={onOpenDay} />
      </nav>
      {diaryMonths(days).map(({ year, months }) => (
        <details key={year} className="cms-side-section" open>
          <summary>{year} 年</summary>
          {months.map(({ month, days }) => (
            <ul
              key={month}
              className="diary-side-days"
              aria-label={`${year} 年 ${Number(month)} 月`}
            >
              <li className="diary-side-month">{Number(month)} 月</li>
              {days.map((day) => (
                <li key={day}>
                  <button
                    type="button"
                    aria-current={day === current ? 'page' : undefined}
                    onClick={() => onOpenDay(day)}
                  >
                    <b>{Number(day.slice(8))}</b>
                    <span>星期{WEEKDAY[noon(day).getDay()]}</span>
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </details>
      ))}
    </>
  );
}

/** 「補寫」: pick a date, then 寫這天 opens it (creating the entry). A button,
 * not onChange: iOS fills a date as soon as its wheel opens. */
export function DiaryPickDay({
  onOpenDay,
  className = '',
}: {
  onOpenDay: (day: string) => void;
  className?: string;
}) {
  const [day, setDay] = useState('');
  return (
    <form
      className={`diary-pick-day ${className}`}
      onSubmit={(event) => {
        event.preventDefault();
        if (isValidDay(day)) onOpenDay(day);
        setDay('');
      }}
    >
      <CalendarPlus size={16} aria-hidden="true" />
      <span>補寫</span>
      <input
        type="date"
        aria-label="補寫哪一天的日記"
        max={dayString(new Date())}
        value={day}
        onChange={(event) => setDay(event.currentTarget.value)}
      />
      <button type="submit" disabled={!isValidDay(day)}>
        寫這天
      </button>
    </form>
  );
}
