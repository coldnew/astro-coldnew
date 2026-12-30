import {
  BookOpen,
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock,
  ImagePlus,
  MessageCircle,
  Play,
  Plus,
  Search,
  Shuffle,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { addDays } from '../../lib/calendar-dates.mjs';
import { dayString, diaryToday, isValidDay } from '../../lib/date-mention';
import { diaryTags, linkDiaryTags } from '../../lib/diary-tags';
import { isVideoSrc } from '../../lib/image-files';
import { ChatMarkdown } from './ChatMarkdown';
import {
  DiaryStory,
  reviewSlides,
  type StorySlide,
  storySlides,
} from './DiaryStory';
import { noteImageUrl } from './page-context';
import { fetchJson } from './request-utils';
import '../../styles/diary.css';
import { haptic } from './offline-photos';

/** One year's entry for a date, as `/api/workspace/daily/same-day` lists it. */
export type DiaryEntry = {
  day: string;
  path: string;
  id: string;
  markdown: string;
  updatedAt?: string;
  /** The chosen representative photo, as its `src` is written. */
  diaryCover?: string;
  /** 整理這一天's result (frontmatter), when the day has one. */
  summary?: string;
  summaryTitle?: string;
  summaryQuote?: string;
  followUp?: string;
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

/**
 * 年輪尺: this year and every earlier one back to the first written, newest
 * first, with how many were written and how many left empty.
 */
export function diaryRuler(day: string, entries: DiaryEntry[]) {
  const year = Number(day.slice(0, 4));
  const now = entries.find((entry) => entry.day === day);
  const rows = [{ year, day, entry: now }, ...pastYears(day, entries)];
  const written = rows.filter((row) => row.entry).length;
  return {
    rows,
    written,
    empty: rows.length - written,
    from: rows.at(-1)?.year ?? year,
    to: year,
  };
}

const PHOTO =
  /<NoteImage\b[^>]*?\bsrc="([^"]+)"[^>]*>|!\[[^\]]*\]\(([^)\s]+)[^)]*\)/g;

/** Each photo's `src` as written, with the URL the app shows it at. */
function photoSources(markdown: string, path: string) {
  return [...markdown.matchAll(PHOTO)].flatMap((match) => {
    const src = match[1] ?? match[2];
    const url = noteImageUrl(src, path);
    return url ? [{ src, url }] : [];
  });
}

/** A day's representative photo: the chosen one, else its first picture. */
export function diaryCover(entry: DiaryEntry) {
  const photos = photoSources(entry.markdown, entry.path);
  return (
    photos.find((photo) => photo.src === entry.diaryCover)?.url ??
    photos.find((photo) => !isVideoSrc(photo.url))?.url
  );
}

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
      // A bookmark card reads as a link to its page.
      .replace(/<Bookmark\b[^>]*\/>/g, (tag) => {
        const attr = (name: string) =>
          new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1];
        const url = attr('url');
        return url ? `[${attr('title') || url}](${url})` : '';
      })
      // Other components (Mark, cards…): keep their words, drop the tags.
      .replace(/<\/?[A-Z]\w*\b[^>]*>/g, '')
      // An empty line the editor kept as a break.
      .replace(/^<br\s*\/?>$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
  );
}

export type DiarySegment =
  | { kind: 'text'; text: string }
  | { kind: 'photos'; urls: string[] };

/** Callouts (`> [!WARNING] …`, like the 補寫 note) are not the day's words. */
const withoutAlerts = (text: string) =>
  text.replace(/^>\s*\[![A-Za-z]+\][^\n]*(\n>[^\n]*)*/gm, '');

/** An entry's words on one line, for a preview: no links, headings or bare URLs. */
export function diaryExcerpt(markdown: string) {
  return (
    withoutAlerts(diaryText(markdown))
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      // The template's headings (「## 今天」) and chat stamps (`10:57`) aren't the day's words.
      .replace(/^#{1,6}\s.*$/gm, '')
      .replace(/^\d{1,2}:\d{2}\s*/gm, '')
      // MDX escapes (`https\://`) read as plain text.
      .replace(/\\([^\s\w])/g, '$1')
      .replace(/\*\*|__/g, '')
      .replace(/https?:\/\/\S+/g, '')
      .replace(/\s*\n\s*/g, ' ')
      .trim()
  );
}

/** An entry as it reads: words and photo groups in written order. */
export function diarySegments(markdown: string, path: string) {
  const source = markdown.replace(/<\/?ImageCarousel\b[^>]*>/g, '');
  const segments: DiarySegment[] = [];
  const addText = (chunk: string) => {
    const text = diaryText(chunk);
    if (text) segments.push({ kind: 'text', text });
  };
  let at = 0;
  for (const match of source.matchAll(PHOTO)) {
    addText(source.slice(at, match.index));
    at = (match.index ?? 0) + match[0].length;
    const url = noteImageUrl(match[1] ?? match[2], path);
    if (!url) continue;
    const last = segments.at(-1);
    if (last?.kind === 'photos') last.urls.push(url);
    else segments.push({ kind: 'photos', urls: [url] });
  }
  addText(source.slice(at));
  return segments;
}

/** A day's photos full screen: swipe between them, ✕ or Escape closes. */
function PhotoViewer({
  urls,
  start,
  label,
  onClose,
  cover,
  onSetCover,
}: {
  urls: string[];
  start: number;
  label: string;
  onClose: () => void;
  cover?: string;
  onSetCover?: (url: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(start);
  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    node
      .querySelector('.diary-viewer-track')
      ?.children[start]?.scrollIntoView({ inline: 'start' });
  }, [start]);
  return (
    <dialog
      ref={dialog}
      className="diary-viewer"
      aria-label={label}
      onClose={onClose}
    >
      <button
        type="button"
        className="diary-viewer-close"
        aria-label="關閉照片"
        onClick={() => dialog.current?.close()}
      >
        <X size={22} aria-hidden="true" />
      </button>
      {onSetCover && urls[shown] && !isVideoSrc(urls[shown]) && (
        <button
          type="button"
          className="diary-viewer-cover"
          aria-pressed={urls[shown] === cover}
          onClick={() => onSetCover(urls[shown])}
        >
          {urls[shown] === cover ? '✓ 代表照片' : '設為代表照片'}
        </button>
      )}
      <div
        className="diary-viewer-track"
        onScroll={(event) =>
          setShown(
            Math.round(
              event.currentTarget.scrollLeft / event.currentTarget.clientWidth
            )
          )
        }
      >
        {urls.map((src, n) =>
          isVideoSrc(src) ? (
            // biome-ignore lint/a11y/useMediaCaption: personal videos have no captions
            <video
              key={src}
              src={`${src}#t=0.1`}
              aria-label={`${label} ${n + 1}／${urls.length}`}
              controls
              playsInline
              preload="metadata"
            />
          ) : (
            <img
              key={src}
              src={src}
              alt={`${label} ${n + 1}／${urls.length}`}
            />
          )
        )}
      </div>
    </dialog>
  );
}

/** Photos that open full screen when tapped. */
function TapPhotos({
  urls,
  label,
  className,
  cover,
  onSetCover,
}: {
  urls: string[];
  label: string;
  className: string;
  cover?: string;
  onSetCover?: (url: string) => void;
}) {
  const [open, setOpen] = useState<number>();
  // A day's only video plays in place at its own shape (a portrait reel too).
  if (
    className === 'diary-reader-photo' &&
    urls.length === 1 &&
    isVideoSrc(urls[0])
  )
    return (
      <div className={className}>
        {/* biome-ignore lint/a11y/useMediaCaption: personal videos have no captions */}
        <video
          src={`${urls[0]}#t=0.1`}
          aria-label={label}
          controls
          playsInline
          preload="metadata"
        />
      </div>
    );
  return (
    <div className={className}>
      {urls.map((src, n) => (
        <button
          key={src}
          type="button"
          className="diary-photo-button"
          aria-label={`放大${label} ${n + 1}`}
          onClick={() => setOpen(n)}
        >
          {isVideoSrc(src) ? (
            <>
              {/* #t=0.1 makes iOS show the first frame as the thumbnail. */}
              {/* biome-ignore lint/a11y/useMediaCaption: personal videos have no captions */}
              <video
                src={`${src}#t=0.1`}
                aria-label={`${label} ${n + 1}`}
                muted
                playsInline
                preload="metadata"
              />
              <span className="diary-video-badge" aria-hidden="true">
                <Play size={16} fill="currentColor" />
              </span>
            </>
          ) : (
            <img src={src} alt={`${label} ${n + 1}`} loading="lazy" />
          )}
        </button>
      ))}
      {open !== undefined && (
        <PhotoViewer
          urls={urls}
          start={open}
          label={label}
          onClose={() => setOpen(undefined)}
          cover={cover}
          onSetCover={onSetCover}
        />
      )}
    </div>
  );
}

/** A written day for reading: no editor, no toolbars; 編輯 opens the editor. */
export function DiaryReader({
  entry,
  onOpenPage,
  onSetCover,
  chat,
}: {
  entry: DiaryEntry;
  onOpenPage: (id: string) => void;
  /** Saves the day's representative photo (its `src` as written). */
  onSetCover?: (src: string) => void;
  /** Today: timed lines read as sent messages. */
  chat?: boolean;
}) {
  const cover = diaryCover(entry);
  const setCover =
    onSetCover &&
    ((url: string) => {
      const src = photoSources(entry.markdown, entry.path).find(
        (photo) => photo.url === url
      )?.src;
      if (src) onSetCover(src);
    });
  return (
    <div className={chat ? 'diary-reader diary-reader-chat' : 'diary-reader'}>
      {diarySegments(entry.markdown, entry.path).map((segment, index) =>
        segment.kind === 'text' ? (
          <DiaryText
            // biome-ignore lint/suspicious/noArrayIndexKey: segments have no id and never reorder.
            key={index}
            text={segment.text}
            onOpenPage={onOpenPage}
          />
        ) : (
          <TapPhotos
            // biome-ignore lint/suspicious/noArrayIndexKey: as above.
            key={index}
            urls={segment.urls}
            label={
              entry.day
                ? `${diaryDateLine(entry.day).split(' · ')[0]}的照片`
                : '年度回顧的照片'
            }
            className={
              segment.urls.length === 1
                ? 'diary-reader-photo'
                : segment.urls.length === 2
                  ? 'diary-photos diary-photos-pair'
                  : 'diary-photos'
            }
            cover={cover}
            onSetCover={setCover}
          />
        )
      )}
    </div>
  );
}

/** Fired with a tag (`旅行`) when one is tapped in the diary. */
export const DIARY_TAG_EVENT = 'diary-tag';

/**
 * Paragraphs that start with a time (`07:40 …`) as rows with the time in
 * its own column; other paragraphs stay together as Markdown.
 */
export function timedBlocks(text: string) {
  const blocks: { time?: string; text: string }[] = [];
  for (const paragraph of text.split(/\n{2,}/)) {
    const match = /^([01]?\d|2[0-3]):([0-5]\d)\s+([\s\S]*)$/.exec(paragraph);
    const last = blocks.at(-1);
    if (match)
      blocks.push({
        time: `${match[1].padStart(2, '0')}:${match[2]}`,
        text: match[3],
      });
    else if (last && !last.time) last.text += `\n\n${paragraph}`;
    else blocks.push({ text: paragraph });
  }
  return blocks;
}

function DiaryText({
  text,
  onOpenPage: openPage,
}: {
  text: string;
  onOpenPage: (id: string) => void;
}) {
  // A tag link searches the diary for it (CmsApp listens).
  const onOpenPage = (id: string) =>
    id.startsWith('#tag:')
      ? window.dispatchEvent(
          new CustomEvent(DIARY_TAG_EVENT, { detail: id.slice(5) })
        )
      : openPage(id);
  return timedBlocks(linkDiaryTags(text)).map((block, index) =>
    block.time ? (
      // biome-ignore lint/suspicious/noArrayIndexKey: blocks never reorder.
      <div key={index} className="diary-timed">
        <time>{block.time}</time>
        <ChatMarkdown text={block.text} onOpenPage={onOpenPage} />
      </div>
    ) : (
      // biome-ignore lint/suspicious/noArrayIndexKey: as above.
      <ChatMarkdown key={index} text={block.text} onOpenPage={onOpenPage} />
    )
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
  return (
    <TapPhotos
      urls={photos}
      label={`${entry.day.slice(0, 4)} 年的照片`}
      className="diary-photos"
    />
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
      {text && <DiaryText text={text} onOpenPage={onOpenPage} />}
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

/** 年輪尺: one line per year, written or empty; a line opens that year. */
function DiaryRuler({
  day,
  entries,
  onOpenDay,
}: {
  day: string;
  entries: DiaryEntry[];
  onOpenDay: (day: string) => void;
}) {
  const ruler = diaryRuler(day, entries);
  return (
    <section className="diary-ruler" aria-label="年輪尺">
      <ol>
        {ruler.rows.map(({ year, day: other, entry }) => (
          <li key={year} data-empty={entry ? undefined : true}>
            <button type="button" onClick={() => onOpenDay(other)}>
              <b>{year}</b>
              <span>
                {entry ? diaryExcerpt(entry.markdown) || '（照片）' : '空著'}
              </span>
            </button>
          </li>
        ))}
      </ol>
      <p className="diary-muted">
        {ruler.from} – {ruler.to}　寫過 {ruler.written} 年 · 空著 {ruler.empty}{' '}
        年
      </p>
    </section>
  );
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
  onAddTime,
}: {
  workspaceId: string;
  day: string;
  refresh?: unknown;
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
  /** Pick photos for this day's entry; left out for a read-only page. */
  onAddPhoto?: () => void;
  /** Writes the current time (`07:40 `) where the caret is. */
  onAddTime?: () => void;
}) {
  const entries = useSameDay(workspaceId, day.slice(5), refresh);
  const years = pastYears(day, entries);
  // A year, every year stacked (全部), or one line per year (年輪尺).
  const [open, setOpen] = useState<number | 'all' | 'ruler'>();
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
        {onAddTime && (
          <button
            type="button"
            className="diary-add-photo"
            // Keep the caret in the text.
            onPointerDown={(event) => event.preventDefault()}
            onMouseDown={(event) => event.preventDefault()}
            onClick={onAddTime}
          >
            <Clock size={18} aria-hidden="true" />
            <span>時間</span>
          </button>
        )}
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
      {/* 全部 and 年輪尺 only once another year was written: one year has nothing to compare. */}
      <div className="diary-year-tabs">
        {(years.some((item) => item.entry)
          ? (['all', 'ruler'] as const)
          : []
        ).map((mode) => (
          <button
            key={mode}
            type="button"
            className="written diary-year-mode"
            aria-pressed={open === mode}
            onClick={() => setOpen(open === mode ? undefined : mode)}
          >
            {mode === 'all' ? '全部' : '年輪尺'}
          </button>
        ))}
        {years.map(({ year, day: other, entry }) => (
          <button
            key={year}
            type="button"
            className={entry ? 'written' : 'missing'}
            aria-pressed={open === year}
            aria-label={entry ? `${year} 年` : `${year} 年（沒寫，點一下補寫）`}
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
      {open === 'all' && (
        <section className="diary-all" aria-label="每一年的這一天">
          {years.map(({ year, day: other, entry }) =>
            entry ? (
              <article
                key={year}
                className="diary-past"
                aria-label={`${year} 年的這一天`}
              >
                <h3>
                  {year}
                  <small>{Number(day.slice(0, 4)) - year} 年前</small>
                </h3>
                <DiaryEntryBody entry={entry} onOpenPage={onOpenPage} />
                <button type="button" onClick={() => onOpenDay(other)}>
                  編輯 {year} 年
                </button>
              </article>
            ) : (
              <p key={year} className="diary-all-missing">
                {year} 沒寫{' '}
                <button type="button" onClick={() => onOpenDay(other)}>
                  補寫這一年
                </button>
              </p>
            )
          )}
        </section>
      )}
      {open === 'ruler' && (
        <DiaryRuler day={day} entries={entries} onOpenDay={onOpenDay} />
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

/** The Monday that starts `day`'s week. */
export function weekStart(day: string) {
  const date = noon(day);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dayString(date);
}

export type DiaryWeek = { from: string; to: string; entries: DiaryEntry[] };

/** Written days as weeks (Monday to Sunday), newest week first, days in order. */
export function diaryWeeks(entries: DiaryEntry[]): DiaryWeek[] {
  const weeks = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const from = weekStart(entry.day);
    weeks.set(from, [...(weeks.get(from) ?? []), entry]);
  }
  return [...weeks]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([from, days]) => {
      const to = noon(from);
      to.setDate(to.getDate() + 6);
      return {
        from,
        to: dayString(to),
        entries: [...days].sort((a, b) => a.day.localeCompare(b.day)),
      };
    });
}

const shortDay = (day: string) =>
  `${Number(day.slice(5, 7))}/${Number(day.slice(8))}`;

/**
 * 記錄's greeting: the newest follow-up question from the last 7 days that
 * was neither answered nor skipped (keyed by its day).
 */
export function pickFollowUp(
  entries: DiaryEntry[],
  today: string,
  done: string[]
) {
  const from = addDays(today, -7);
  const entry = entries
    .filter(
      (item) =>
        item.followUp &&
        item.day >= from &&
        item.day <= today &&
        !done.includes(item.day)
    )
    .sort((a, b) => b.day.localeCompare(a.day))[0];
  return entry && { day: entry.day, question: entry.followUp as string };
}

const FOLLOW_UPS = 'diary-follow-ups-done';
const readDone = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(FOLLOW_UPS) ?? '[]');
  } catch {
    return [];
  }
};

const SEEN = 'diary-seen';
const readSeen = (): string[] => {
  try {
    return JSON.parse(localStorage.getItem(SEEN) ?? '[]');
  } catch {
    return [];
  }
};

type Ring = { key: string; label: string; entries: DiaryEntry[] };

/**
 * 今日, 本週, 上週 and 本月, each only when it has a written day, oldest day
 * first. A key changes when a day is added, so the circle lights up again.
 */
export function periodRings(entries: DiaryEntry[], today: string): Ring[] {
  const sorted = [...entries].sort((a, b) => a.day.localeCompare(b.day));
  const week = weekStart(today);
  const lastWeekDate = noon(week);
  lastWeekDate.setDate(lastWeekDate.getDate() - 7);
  const lastWeek = dayString(lastWeekDate);
  const month = today.slice(0, 7);
  const ring = (key: string, label: string, list: DiaryEntry[]) =>
    list.length
      ? [
          {
            key: `${key}:${list.length}:${list.at(-1)?.updatedAt ?? ''}`,
            label,
            entries: list,
          },
        ]
      : [];
  return [
    ...ring(
      `today:${today}`,
      '今日',
      sorted.filter((entry) => entry.day === today)
    ),
    ...ring(
      `week:${week}`,
      '本週',
      sorted.filter((entry) => entry.day >= week && entry.day <= today)
    ),
    ...ring(
      `lastweek:${lastWeek}`,
      '上週',
      sorted.filter((entry) => entry.day >= lastWeek && entry.day < week)
    ),
    ...ring(
      `month:${month}`,
      '本月',
      sorted.filter(
        (entry) => entry.day.startsWith(month) && entry.day <= today
      )
    ),
  ];
}

/** Instagram-style circles: 今日, 本週, 上週, 本月, earlier years of today, pinned #tags. */
function DiaryRings({
  rings,
  seen,
  onPlay,
  review,
}: {
  rings: Ring[];
  seen: string[];
  onPlay: (from: number) => void;
  /** The 年度回顧, first and on its own: it plays only itself. */
  review?: {
    key: string;
    label: string;
    entry: DiaryEntry;
    onPlay: () => void;
  };
}) {
  if (!rings.length && !review) return null;
  const reviewCover = review && diaryCover(review.entry);
  return (
    <section aria-label="限動" className="diary-rings">
      {review && (
        <button
          type="button"
          className={`diary-ring-review${seen.includes(review.key) ? ' seen' : ''}`}
          onClick={review.onPlay}
        >
          <span className="diary-ring">
            {reviewCover ? (
              <img src={reviewCover} alt="" />
            ) : (
              <b>
                <Sparkles size={26} aria-hidden="true" />
              </b>
            )}
          </span>
          {review.label}
        </button>
      )}
      {rings.map((ring, index) => {
        const newest = ring.entries.at(-1);
        // The newest photo in the circle, so 本月 isn't blank when today has none.
        const cover = ring.entries
          .map((entry) => diaryCover(entry))
          .findLast(Boolean);
        return (
          <button
            key={ring.key}
            type="button"
            className={seen.includes(ring.key) ? 'seen' : undefined}
            onClick={() => onPlay(index)}
          >
            <span className="diary-ring">
              {cover ? (
                <img src={cover} alt="" />
              ) : (
                <b>
                  {diaryExcerpt(newest?.markdown ?? '').slice(0, 1) || '日'}
                </b>
              )}
            </span>
            {ring.label}
          </button>
        );
      })}
    </section>
  );
}

/**
 * Coming back to today's entry after a break (30 min) starts a new timed
 * line, as Nenrin does; a blank day or a first write needs none.
 */
export function needsDiaryTime(
  markdown: string,
  updatedAt: string | undefined,
  now: Date
) {
  if (!markdown.trim() || !updatedAt) return false;
  return now.getTime() - new Date(updatedAt).getTime() >= 30 * 60 * 1000;
}

/**
 * The 年度回顧 buttons: every year with one, this year, and in January last
 * year too (a review is often written just after the year ends). Newest first.
 */
export function yearReviewYears(reviews: number[], today: string) {
  const year = Number(today.slice(0, 4));
  const extra = today.slice(5, 7) === '01' ? [year, year - 1] : [year];
  return [...new Set([...reviews, ...extra])].sort((a, b) => b - a);
}

/** A Retro-style week: its dates, days written and photos; tap to play it. */
export type DiaryPeriodKind = 'day' | 'week' | 'month' | 'year';
export type DiaryPeriod = {
  key: string;
  year: string;
  title: string;
  entries: DiaryEntry[];
};

/** Written days by week, month or year: newest first, days oldest first. */
export function diaryPeriods(
  entries: DiaryEntry[],
  by: DiaryPeriodKind
): DiaryPeriod[] {
  if (by === 'week')
    return diaryWeeks(entries).map((week) => ({
      key: week.from,
      year: week.from.slice(0, 4),
      title: `${shortDay(week.from)} – ${shortDay(week.to)}`,
      entries: week.entries,
    }));
  const groups = new Map<string, DiaryEntry[]>();
  for (const entry of entries) {
    const key = entry.day.slice(0, { day: 10, month: 7, year: 4 }[by]);
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups]
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([key, days]) => ({
      key,
      year: key.slice(0, 4),
      title:
        by === 'day'
          ? `${shortDay(key)} ${new Date(`${key}T00:00`).toLocaleDateString('zh-TW', { weekday: 'short' })}`
          : by === 'month'
            ? `${Number(key.slice(5))} 月`
            : `${key} 年`,
      entries: [...days].sort((a, b) => a.day.localeCompare(b.day)),
    }));
}

/** reviewStats without its day count, for where the count shows anyway. */
const statsTail = (entries: DiaryEntry[]) =>
  reviewStats(entries).replace(/^寫了 \d+ 天( · )?/, '');

/** A week, month or year as a Retro-style card of its photos. */
function DiaryPeriodCard({
  period,
  open,
  onToggle,
  onPlay,
  onOpenDay,
  onOpenPage,
}: {
  period: DiaryPeriod;
  open: boolean;
  onToggle: () => void;
  onPlay: () => void;
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
}) {
  const photos = period.entries.flatMap((entry) =>
    diaryPhotos(entry.markdown, entry.path).filter((url) => !isVideoSrc(url))
  );
  // The words first, then photos: one row of them when there are words.
  const excerpt = period.entries
    .map((entry) => diaryExcerpt(entry.markdown))
    .find(Boolean)
    ?.slice(0, 200);
  const shown = photos.slice(0, excerpt ? 3 : 6);
  return (
    <article className="diary-week">
      {/* A tap reads the entries; the story player is its own button. */}
      <button type="button" aria-expanded={open} onClick={onToggle}>
        <header>
          <strong>{period.title}</strong>
          <span>{reviewStats(period.entries)}</span>
        </header>
        {excerpt && <span className="diary-week-text">{excerpt}</span>}
        {shown.length > 0 && (
          <span className="diary-week-grid">
            {shown.map((src, index) => (
              <span key={src}>
                <img src={src} alt="" loading="lazy" />
                {index === shown.length - 1 && photos.length > shown.length && (
                  <b>+{photos.length - shown.length}</b>
                )}
              </span>
            ))}
          </span>
        )}
      </button>
      {open && (
        <div className="diary-week-open">
          {photos.length > 0 && (
            <button type="button" className="diary-week-play" onClick={onPlay}>
              <Play size={15} aria-hidden="true" /> 播放限動
            </button>
          )}
          {period.entries.map((entry) => (
            <article key={entry.path} className="diary-week-entry">
              <button
                type="button"
                className="diary-week-day"
                onClick={() => onOpenDay(entry.day)}
              >
                {diaryDateLine(entry.day)}
              </button>
              <DiaryEntryBody entry={entry} onOpenPage={onOpenPage} />
            </article>
          ))}
        </div>
      )}
    </article>
  );
}

/** A day card's title: its first line of words, skipping headings and the time. */
export function diaryCardTitle(markdown: string, max = 40) {
  const line = withoutAlerts(diaryText(markdown))
    .split('\n')
    // Headings are the template's structure (「## 今天」), not what was written.
    .filter((text) => !/^#{1,6}\s/.test(text))
    .map((text) =>
      text
        .replace(/^([01]\d|2[0-3]):[0-5]\d\s*/, '')
        .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
        .replace(/\\([^\s\w])/g, '$1')
        .replace(/\*\*|__/g, '')
        .trim()
    )
    .find(Boolean);
  return line && line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const weekdayOf = (day: string) =>
  noon(day).toLocaleDateString('zh-TW', { weekday: 'short' });

/**
 * 記錄's day card, after Ray: a big date, a title, the words and a collage.
 * Folded, it is three lines and one photo; a tap unfolds it.
 */
/** The card last opened from 記錄; coming back scrolls to it, as a native list does. */
let returnDay: string | undefined;

function DiaryDayCard({
  entry,
  onOpenDay,
}: {
  entry: DiaryEntry;
  onOpenDay: (day: string) => void;
}) {
  const cover = diaryCover(entry);
  const title =
    entry.summaryTitle ?? diaryCardTitle(entry.markdown) ?? '（只有照片）';
  // Without a summary, the preview goes on after the line the title already shows.
  // Cleaned like the excerpt, so a link in the first line still matches.
  const line = diaryExcerpt(
    diaryCardTitle(entry.markdown, Number.POSITIVE_INFINITY) ?? ''
  );
  const excerpt = diaryExcerpt(entry.markdown);
  const preview =
    entry.summary ??
    (line && excerpt.startsWith(line)
      ? excerpt.slice(line.length).trim()
      : excerpt);
  return (
    <article id={`diary-day-${entry.day}`} className="diary-card folded">
      <button
        type="button"
        onClick={() => {
          returnDay = entry.day;
          onOpenDay(entry.day);
        }}
      >
        <span className="diary-card-date">
          <b>{Number(entry.day.slice(8))}</b>
          <span>
            {Number(entry.day.slice(5, 7))} 月 · {weekdayOf(entry.day)}
          </span>
        </span>
        <span className="diary-card-fold">
          <strong>{title}</strong>
          {preview && <span>{preview}</span>}
        </span>
        {cover && <img src={cover} alt="" loading="lazy" />}
      </button>
    </article>
  );
}

/** One follow-up question at the top of 記錄; 回覆 or 略過 retires it. */
function DiaryGreeting({
  entries,
  today,
  onReply,
}: {
  entries: DiaryEntry[];
  today: string;
  onReply: (question: string) => void;
}) {
  const [done, setDone] = useState(readDone);
  const pick = pickFollowUp(entries, today, done);
  if (!pick) return null;
  const retire = () => {
    // Keep the list short: days older than the 7-day window never show again.
    const next = [...done.filter((day) => day >= addDays(today, -7)), pick.day];
    localStorage.setItem(FOLLOW_UPS, JSON.stringify(next));
    setDone(next);
  };
  return (
    <article className="diary-card diary-greeting" aria-label="問候">
      <span className="diary-muted">{shortDay(pick.day)} 的你留下一個問題</span>
      <strong>{pick.question}</strong>
      <div>
        <button
          type="button"
          onClick={() => {
            retire();
            onReply(pick.question);
          }}
        >
          回覆
        </button>
        <button type="button" onClick={retire}>
          略過
        </button>
      </div>
    </article>
  );
}

/**
 * 記錄's week of photos: one square a day (its photo, or a dot when written
 * without one), the month and how many days it has. Tap a day to go to its
 * card; swipe or the arrows for another week. The whole month is 日曆's job.
 */
function DiaryWeekStrip({
  entries,
  today,
  onPick,
}: {
  entries: DiaryEntry[];
  today: string;
  onPick: (day: string) => void;
}) {
  const [from, setFrom] = useState(() => weekStart(today));
  const touch = useRef<number | undefined>(undefined);
  const move = (weeks: number) => {
    const date = noon(from);
    date.setDate(date.getDate() + weeks * 7);
    const next = dayString(date);
    if (next <= today) setFrom(next);
  };
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = noon(from);
    date.setDate(date.getDate() + index);
    return dayString(date);
  });
  const byDay = new Map(entries.map((entry) => [entry.day, entry]));
  const month = days[3].slice(0, 7);
  const count = entries.filter((entry) => entry.day.startsWith(month)).length;
  return (
    <section
      className="diary-strip"
      aria-label="這一週"
      onTouchStart={(event) => {
        touch.current = event.touches[0]?.clientX;
      }}
      onTouchEnd={(event) => {
        const dx =
          (event.changedTouches[0]?.clientX ?? 0) - (touch.current ?? 0);
        if (touch.current !== undefined && Math.abs(dx) > 50)
          move(dx < 0 ? 1 : -1);
        touch.current = undefined;
      }}
    >
      <header>
        <strong>
          {Number(month.slice(5))}月 {month.slice(0, 4)}
        </strong>
        <span>已記 {count} 篇</span>
        <button type="button" aria-label="上一週" onClick={() => move(-1)}>
          <ChevronLeft size={18} aria-hidden="true" />
        </button>
        <button
          type="button"
          aria-label="下一週"
          disabled={from === weekStart(today)}
          onClick={() => move(1)}
        >
          <ChevronRight size={18} aria-hidden="true" />
        </button>
      </header>
      <div>
        {days.map((day) => {
          const entry = byDay.get(day);
          const cover = entry && diaryCover(entry);
          if (day > today) return <span key={day} />;
          return (
            <button
              key={day}
              type="button"
              disabled={!entry}
              aria-label={`${shortDay(day)}${entry ? '' : '（沒寫）'}`}
              aria-current={day === today ? 'date' : undefined}
              onClick={() => onPick(day)}
            >
              <small>{weekdayOf(day).replace('週', '')}</small>
              <span>
                {cover ? (
                  <img src={cover} alt="" loading="lazy" />
                ) : (
                  entry && <i />
                )}
              </span>
              <small>{Number(day.slice(8))}</small>
            </button>
          );
        })}
      </div>
    </section>
  );
}

/**
 * 日記's home (記錄): story circles (本週 and 那年今日), the week of photos,
 * then a card a day, newest first; 週/月/年 group them instead.
 */
export function DiaryHome({
  workspaceId,
  days,
  highlights,
  onOpenDay,
  onOpenPage,
  reviews = [],
  onOpenYear,
  storiesOnly = false,
  cardsOnly = false,
  onCalendar,
  onReply,
}: {
  workspaceId: string;
  days: string[];
  highlights: string[];
  onOpenDay: (day: string) => void;
  onOpenPage: (id: string) => void;
  /** The 年度回顧 pages, by year. */
  reviews?: { year: number; id: string }[];
  onOpenYear?: (year: number) => void;
  /** Wide screens: just the 限動 circles; the desk shows the rest. */
  storiesOnly?: boolean;
  /** The desk's 記錄 tab: the cards, with the circles already above. */
  cardsOnly?: boolean;
  /** 補寫錯過的日子 goes to the calendar. */
  onCalendar?: () => void;
  /** 回覆 on the greeting: answer its question in today's chat. */
  onReply?: (question: string) => void;
}) {
  const today = diaryToday();
  const past = useSameDay(workspaceId, today.slice(5), undefined).filter(
    (entry) => entry.day !== today
  );
  const [entries, setEntries] = useState<DiaryEntry[]>();
  const [by, setBy] = useState<DiaryPeriodKind>('day');
  const [shown, setShown] = useState(8);
  const [open, setOpen] = useState<string>();
  // Day cards: the newest three start open; a tap flips one.
  const [seen, setSeen] = useState(readSeen);
  const [story, setStory] = useState<{
    label: string;
    recap?: string;
    entries: DiaryEntry[];
    keys: string[];
    given?: StorySlide[];
    pageId?: string;
  }>();
  // This year's 年度回顧 (or last year's) plays as the first circle.
  const thisYear = Number(today.slice(0, 4));
  const featured = reviews
    .filter((item) => item.year >= thisYear - 1)
    .sort((a, b) => b.year - a.year)[0];
  const featuredId = featured?.id;
  const [review, setReview] = useState<DiaryEntry>();
  useEffect(() => {
    if (!featuredId) return setReview(undefined);
    let live = true;
    fetchJson<{
      post: { path: string; markdown?: string; updatedAt?: string };
    }>(`/api/workspace/page?id=${encodeURIComponent(featuredId)}`)
      .then(
        ({ post }) =>
          live &&
          setReview({
            day: '',
            id: featuredId,
            path: post.path,
            markdown: post.markdown ?? '',
            updatedAt: post.updatedAt,
          })
      )
      .catch(() => live && setReview(undefined));
    return () => {
      live = false;
    };
  }, [featuredId]);
  const reviewStory = review && featured ? reviewSlides(review) : [];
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
  }, [workspaceId, today]);
  const periods = diaryPeriods(entries ?? [], by);
  // Taken when the list mounts, so the re-render right after a tap doesn't use it up.
  const [returnTo] = useState(() => {
    const day = returnDay;
    returnDay = undefined;
    return day;
  });
  const restored = useRef(false);
  useEffect(() => {
    if (!returnTo || !entries || restored.current) return;
    const card = document.getElementById(`diary-day-${returnTo}`);
    if (card) {
      restored.current = true;
      // After the frame: opening a view scrolls the page to the top first.
      requestAnimationFrame(() =>
        requestAnimationFrame(() => card.scrollIntoView({ block: 'center' }))
      );
      return;
    }
    const index = periods.findIndex((item) => item.key === returnTo);
    if (index >= shown) setShown(index + 1);
    else restored.current = true;
  }, [returnTo, entries, shown, periods]);
  // A circle needs a photo or video to play; the words are read in the day.
  const rings: Ring[] = [
    ...periodRings(entries ?? [], today),
    ...past.map((entry) => ({
      key: `day:${entry.day}`,
      label: `${Number(today.slice(0, 4)) - Number(entry.day.slice(0, 4))} 年前`,
      entries: [entry],
    })),
    ...highlights.flatMap((tag) => {
      const list = highlightEntries(entries ?? [], tag);
      return list.length
        ? [
            {
              key: `tag:${tag}:${list.at(-1)?.day}`,
              label: `#${tag}`,
              entries: list,
            },
          ]
        : [];
    }),
  ].filter((ring) => storySlides(ring.entries).length > 0);
  const play = (label: string, list: Ring[]) =>
    setStory({
      label,
      entries: list.flatMap((ring) => ring.entries),
      keys: list.map((ring) => ring.key),
    });
  return (
    <div className="diary-home">
      {!cardsOnly && (
        <DiaryRings
          rings={rings}
          seen={seen}
          onPlay={(from) => play('限動', rings.slice(from))}
          review={
            review && featured && reviewStory.length
              ? {
                  key: `review:${featured.year}:${review.updatedAt ?? ''}`,
                  label: `${featured.year} 回顧`,
                  entry: review,
                  onPlay: () =>
                    setStory({
                      label: `${featured.year} 年度回顧`,
                      entries: [],
                      keys: [
                        `review:${featured.year}:${review.updatedAt ?? ''}`,
                      ],
                      given: reviewStory,
                      pageId: featured.id,
                    }),
                }
              : undefined
          }
        />
      )}
      {onOpenYear && !cardsOnly && (
        <nav className="diary-year-reviews" aria-label="年度回顧">
          {yearReviewYears(
            reviews.map((item) => item.year),
            today
          )
            // The featured one is the circle above; tap it, then 開啟.
            .filter((year) => !(reviewStory.length && year === featured?.year))
            .map((year) => (
              <button key={year} type="button" onClick={() => onOpenYear(year)}>
                <Sparkles size={15} aria-hidden="true" />
                {year} 年度回顧
                {!reviews.some((item) => item.year === year) && (
                  <small>寫</small>
                )}
              </button>
            ))}
        </nav>
      )}
      {!storiesOnly && (
        <section aria-labelledby="diary-review" className="diary-review">
          <div className="diary-review-head">
            <h2 id="diary-review">記錄</h2>
            {days.some((day) => day < today) && (
              <button
                type="button"
                onClick={() => onOpenDay(randomDay(days, today))}
              >
                <Shuffle size={15} aria-hidden="true" /> 隨機一天
              </button>
            )}
          </div>
          <div className="diary-kinds" role="radiogroup" aria-label="記錄單位">
            {(
              [
                ['day', '日'],
                ['week', '週'],
                ['month', '月'],
                ['year', '年'],
              ] as const
            ).map(([value, name]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={by === value}
                onClick={() => {
                  setBy(value);
                  setShown(8);
                }}
              >
                {name}
              </button>
            ))}
          </div>
          {entries && periods.length === 0 && (
            <p className="diary-muted">還沒有日記，按「今天」開始寫。</p>
          )}
          {by === 'day' && entries && (
            <>
              {onReply && (
                <DiaryGreeting
                  entries={entries}
                  today={today}
                  onReply={onReply}
                />
              )}
              <DiaryWeekStrip
                entries={entries}
                today={today}
                onPick={(day) => {
                  const index = periods.findIndex((item) => item.key === day);
                  if (index >= shown) setShown(index + 1);
                  requestAnimationFrame(() =>
                    document
                      .getElementById(`diary-day-${day}`)
                      ?.scrollIntoView({ block: 'start', behavior: 'smooth' })
                  );
                }}
              />
              {entries[0]?.day !== today && (
                <article className="diary-card diary-card-empty">
                  <strong>今天還沒有故事</strong>
                  <div>
                    <button type="button" onClick={() => onOpenDay(today)}>
                      聊聊
                    </button>
                    {onCalendar && (
                      <button type="button" onClick={onCalendar}>
                        補寫錯過的日子
                      </button>
                    )}
                  </div>
                </article>
              )}
            </>
          )}
          {[...new Set(periods.slice(0, shown).map((item) => item.year))].map(
            (year) => (
              <section key={year} aria-label={`${year} 年`}>
                {by !== 'year' && (
                  <h3 className="diary-rows-year">{year} 年</h3>
                )}
                <div>
                  {periods
                    .slice(0, shown)
                    .filter((item) => item.year === year)
                    .map((period) =>
                      by === 'day' ? (
                        <DiaryDayCard
                          key={period.key}
                          entry={period.entries[0]}
                          onOpenDay={onOpenDay}
                        />
                      ) : (
                        <DiaryPeriodCard
                          key={period.key}
                          period={period}
                          open={open === period.key}
                          onToggle={() =>
                            setOpen(
                              open === period.key ? undefined : period.key
                            )
                          }
                          onOpenDay={onOpenDay}
                          onOpenPage={onOpenPage}
                          onPlay={() =>
                            setStory({
                              label:
                                by === 'week'
                                  ? `${period.year} 年 ${period.title}`
                                  : by === 'month'
                                    ? `${period.year} 年 ${period.title}回顧`
                                    : `${period.title}回顧`,
                              recap:
                                by === 'week'
                                  ? undefined
                                  : by === 'month'
                                    ? `${period.year} 年 ${period.title}`
                                    : period.title,
                              entries: period.entries,
                              keys: [],
                            })
                          }
                        />
                      )
                    )}
                </div>
              </section>
            )
          )}
          {periods.length > shown && (
            <button
              type="button"
              className="diary-more"
              onClick={() => setShown((count) => count + 8)}
            >
              顯示更多
            </button>
          )}
        </section>
      )}
      {story && (
        <DiaryStory
          entries={story.entries}
          label={story.label}
          recap={story.recap}
          given={story.given}
          onOpenPage={
            story.pageId ? () => onOpenPage(story.pageId as string) : undefined
          }
          onOpenDay={onOpenDay}
          onClose={() => {
            // shortcut: marks every ring in the run as seen even if closed early.
            const next = [...new Set([...story.keys, ...seen])].slice(0, 200);
            localStorage.setItem(SEEN, JSON.stringify(next));
            setSeen(next);
            setStory(undefined);
          }}
        />
      )}
    </div>
  );
}

/**
 * 回顧's one-line summary: days written, characters, and the hour most
 * entries were last saved. No streaks or completion rates.
 */
export function reviewStats(entries: DiaryEntry[]) {
  const chars = entries.reduce(
    (sum, entry) => sum + diaryText(entry.markdown).replace(/\s/g, '').length,
    0
  );
  const hours = new Map<number, number>();
  for (const entry of entries) {
    if (!entry.updatedAt) continue;
    const hour = new Date(entry.updatedAt).getHours();
    if (!Number.isNaN(hour)) hours.set(hour, (hours.get(hour) ?? 0) + 1);
  }
  const usual = [...hours].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]?.[0];
  return [
    `寫了 ${entries.length} 天`,
    chars >= 10000 ? `${(chars / 10000).toFixed(1)} 萬字` : `${chars} 字`,
    usual === undefined ? '' : `多在${hourLabel(usual)}寫`,
  ]
    .filter(Boolean)
    .join(' · ');
}

const hourLabel = (hour: number) =>
  `${hour < 5 ? '凌晨' : hour < 12 ? '早上' : hour === 12 ? '中午' : hour < 18 ? '下午' : '晚上'} ${hour % 12 || 12} 點`;

/** A written day before today to reread. */
export function randomDay(days: string[], today: string, random = Math.random) {
  const pool = days.filter((day) => day < today);
  return pool[Math.floor(random() * pool.length)] ?? today;
}

/** 日記's search: every year's entries containing the words, by year. */
export function DiarySearch({
  workspaceId,
  onOpenDay,
  initialQuery = '',
  highlights = [],
  onPin,
}: {
  workspaceId: string;
  onOpenDay: (day: string) => void;
  /** A tapped tag (`#旅行`). */
  initialQuery?: string;
  /** Pinned #tags: each plays as a circle on 記錄. */
  highlights?: string[];
  onPin?: (next: string[]) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [tags, setTags] = useState<{ tag: string; days: number }[]>([]);
  useEffect(() => {
    let live = true;
    fetchJson<{ tags: { tag: string; days: number }[] }>(
      `/api/workspace/daily/tags?workspace=${encodeURIComponent(workspaceId)}`
    )
      .then((data) => live && setTags(data.tags))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [workspaceId]);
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
  // The snippet centres on the first word or tag, not a year.
  const snippetWord =
    words
      .split(/\s+/)
      .find((token) => !/^\d{4}$/.test(token))
      ?.replace(/^#/, '') ?? words;
  // One #tag searched: it can be pinned as a 記錄 circle.
  const tag = /^#([^\s#]+)$/.exec(words)?.[1];
  const pinned = tag !== undefined && highlights.includes(tag);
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
        placeholder="搜尋，例如 #旅行 京都 2024"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {!words && tags.length > 0 && (
        <section aria-labelledby="diary-tags">
          <h2 id="diary-tags">標籤</h2>
          <div className="diary-tags">
            {tags.map(({ tag, days }) => (
              <button
                key={tag}
                type="button"
                onClick={() => setQuery(`#${tag}`)}
              >
                {highlights.includes(tag) && (
                  <Star size={12} aria-label="已釘選" />
                )}
                #{tag} <span className="diary-muted">{days}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {tag && onPin && (
        <button
          type="button"
          className="diary-pin"
          aria-pressed={pinned}
          onClick={() =>
            onPin(
              pinned
                ? highlights.filter((item) => item !== tag)
                : [...highlights, tag]
            )
          }
        >
          <Star size={15} aria-hidden="true" />
          {pinned ? `取消釘選 #${tag}` : `釘選 #${tag}（在記錄播放）`}
        </button>
      )}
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
                  {diaryCover(entry) && (
                    <img
                      className="diary-day-cover"
                      src={diaryCover(entry)}
                      alt=""
                      loading="lazy"
                    />
                  )}
                  <strong>
                    {Number(entry.day.slice(5, 7))} 月{' '}
                    {Number(entry.day.slice(8))} 日
                  </strong>
                  <span>
                    {searchSnippet(diaryExcerpt(entry.markdown), snippetWord)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

/** 日記's tab bar: 記錄, today's entry, and search. */
export type DiaryTab = 'today' | 'home' | 'calendar' | 'ai' | 'search';

export function DiaryTabBar({
  onToday,
  onHome,
  onCalendar,
  onAi,
  onSearch,
  tab,
}: {
  onToday: () => void;
  onHome: () => void;
  onCalendar: () => void;
  onAi: () => void;
  onSearch: () => void;
  tab: DiaryTab;
}) {
  return (
    <nav
      className="cms-tabbar"
      aria-label="日記"
      onClickCapture={() => haptic()}
    >
      <button type="button" aria-pressed={tab === 'home'} onClick={onHome}>
        <BookOpen size={22} aria-hidden="true" />
        <span>記錄</span>
      </button>
      <button
        type="button"
        aria-pressed={tab === 'calendar'}
        onClick={onCalendar}
      >
        <CalendarDays size={22} aria-hidden="true" />
        <span>日曆</span>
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
      <button type="button" aria-pressed={tab === 'ai'} onClick={onAi}>
        <MessageCircle size={22} aria-hidden="true" />
        <span>AI</span>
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
  onCalendar,
  onAi,
  onSearch,
  onOpenDay,
}: {
  days: string[];
  current?: string;
  tab: DiaryTab;
  onToday: () => void;
  onHome: () => void;
  onCalendar: () => void;
  onAi: () => void;
  onSearch: () => void;
  onOpenDay: (day: string) => void;
}) {
  const nav: [string, typeof Plus, () => void, boolean][] = [
    ['今天', Plus, onToday, tab === 'today' && current === diaryToday()],
    ['記錄', BookOpen, onHome, tab === 'home'],
    ['日曆', CalendarDays, onCalendar, tab === 'calendar'],
    ['AI', MessageCircle, onAi, tab === 'ai'],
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
      <DiaryDays days={days} current={current} onOpenDay={onOpenDay} />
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
        max={diaryToday()}
        value={day}
        onChange={(event) => setDay(event.currentTarget.value)}
      />
      <button type="submit" disabled={!isValidDay(day)}>
        寫這天
      </button>
    </form>
  );
}

/** Every day with an entry, by year then month, newest first. */
function DiaryDays({
  days,
  current,
  onOpenDay,
  covers,
}: {
  days: string[];
  current?: string;
  onOpenDay: (day: string) => void;
  /** Each day's representative photo, by day. */
  covers?: Record<string, string | undefined>;
}) {
  return (
    <>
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
                    {covers?.[day] && (
                      <img
                        className="diary-day-cover"
                        src={covers[day]}
                        alt=""
                        loading="lazy"
                      />
                    )}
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

/** The days of `month` (YYYY-MM) as calendar weeks, Monday first; blanks are ''. */
export function monthGrid(month: string) {
  const first = noon(`${month}-01`);
  const blanks = (first.getDay() + 6) % 7;
  const length = new Date(
    first.getFullYear(),
    first.getMonth() + 1,
    0
  ).getDate();
  const cells = [
    ...Array<string>(blanks).fill(''),
    ...Array.from(
      { length },
      (_, i) => `${month}-${String(i + 1).padStart(2, '0')}`
    ),
  ];
  while (cells.length % 7) cells.push('');
  return cells;
}

const shiftMonth = (month: string, by: number) => {
  const date = noon(`${month}-01`);
  date.setMonth(date.getMonth() + by);
  return dayString(date).slice(0, 7);
};

/**
 * 歷年: for every calendar date, how many years have an entry on it, out of the
 * years from the first written to `today`'s.
 */
export function diaryYearGrid(days: string[], today: string) {
  const thisYear = Number(today.slice(0, 4));
  const first = Math.min(
    thisYear,
    ...days.map((day) => Number(day.slice(0, 4)))
  );
  const counts = new Map<string, number>();
  for (const day of new Set(days))
    if (day <= today)
      counts.set(day.slice(5), (counts.get(day.slice(5)) ?? 0) + 1);
  return { years: thisYear - first + 1, counts };
}

/** The latest `MM-DD` on or before today; 2 月 29 日 goes back to a leap year. */
export function latestDate(monthDay: string, today: string) {
  for (let year = Number(today.slice(0, 4)); ; year--) {
    const day = `${year}-${monthDay}`;
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    if (day <= today && (monthDay !== '02-29' || leap)) return day;
  }
}

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

/** 歷年: all 366 dates, each shaded by how many years were written on it. */
export function DiaryYearGrid({
  days,
  onPick,
}: {
  /** Every written day (`YYYY-MM-DD`). */
  days: string[];
  /** A date was chosen, as its latest occurrence up to today. */
  onPick: (day: string) => void;
}) {
  const today = diaryToday();
  const { years, counts } = diaryYearGrid(days, today);
  const covered = counts.size;
  return (
    <section className="diary-year-grid" aria-label="歷年">
      <h2>歷年</h2>
      <p className="diary-muted">
        {years} 年來，366 天裡有 {covered}{' '}
        天寫過。顏色越深，寫過的年份越多；點空白的日子可以補寫。
      </p>
      <div className="diary-year-grid-rows">
        {MONTH_DAYS.map((length, m) => {
          const month = String(m + 1).padStart(2, '0');
          return (
            <div key={month} className="diary-year-grid-row">
              <span className="diary-year-grid-month">{m + 1}月</span>
              {Array.from({ length }, (_, d) => {
                const monthDay = `${month}-${String(d + 1).padStart(2, '0')}`;
                const count = counts.get(monthDay) ?? 0;
                return (
                  <button
                    key={monthDay}
                    type="button"
                    data-level={
                      count ? Math.min(4, Math.ceil((count / years) * 4)) : 0
                    }
                    aria-label={`${m + 1} 月 ${d + 1} 日，${count ? `寫過 ${count} 年` : '沒寫過'}`}
                    title={`${m + 1}/${d + 1}　${count ? `寫過 ${count} 年` : '沒寫過'}`}
                    onClick={() => onPick(latestDate(monthDay, today))}
                  />
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/**
 * 日曆: a month per page with each written day's photo (or a dot). Tapping a
 * past day opens it, writing it if empty; swipe or the arrows change month.
 */
export function DiaryCalendar({
  workspaceId,
  onOpenDay,
}: {
  workspaceId: string;
  onOpenDay: (day: string) => void;
}) {
  const today = diaryToday();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [loaded, setLoaded] = useState<{
    month: string;
    entries: DiaryEntry[];
  }>();
  const [story, setStory] = useState<{
    title: string;
    entries: DiaryEntry[];
  }>();
  const swipe = useRef<number>(undefined);
  useEffect(() => {
    let live = true;
    const end = monthGrid(month).filter(Boolean).at(-1);
    fetchJson<{ entries: DiaryEntry[] }>(
      `/api/workspace/daily/range?workspace=${encodeURIComponent(workspaceId)}&from=${month}-01&to=${end}`
    )
      .then((data) => live && setLoaded({ month, entries: data.entries }))
      .catch(() => live && setLoaded({ month, entries: [] }));
    return () => {
      live = false;
    };
  }, [workspaceId, month]);
  const entries = loaded?.month === month ? loaded.entries : [];
  const byDay = new Map(entries.map((entry) => [entry.day, entry]));
  const go = (by: number) => {
    const next = shiftMonth(month, by);
    if (next <= today.slice(0, 7)) setMonth(next);
  };
  return (
    <div
      className="diary-home diary-calendar"
      onTouchStart={(event) => {
        swipe.current = event.touches[0]?.clientX;
      }}
      onTouchEnd={(event) => {
        const start = swipe.current;
        const end = event.changedTouches[0]?.clientX;
        swipe.current = undefined;
        if (start === undefined || end === undefined) return;
        if (Math.abs(end - start) > 60) go(end < start ? 1 : -1);
      }}
    >
      <header className="diary-calendar-head">
        <button type="button" aria-label="上個月" onClick={() => go(-1)}>
          <ChevronLeft size={22} aria-hidden="true" />
        </button>
        {/* The label shows the month in Chinese; the invisible month field over it opens the picker. */}
        <label className="diary-calendar-month">
          {month.slice(0, 4)} 年 {Number(month.slice(5))} 月
          <input
            type="month"
            aria-label="選擇月份"
            value={month}
            max={today.slice(0, 7)}
            onChange={(event) => {
              if (/^\d{4}-\d{2}$/.test(event.target.value))
                setMonth(event.target.value);
            }}
          />
        </label>
        <button
          type="button"
          aria-label="下個月"
          disabled={month >= today.slice(0, 7)}
          onClick={() => go(1)}
        >
          <ChevronRight size={22} aria-hidden="true" />
        </button>
      </header>
      <div
        className="diary-calendar-grid"
        role="group"
        aria-label={`${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`}
      >
        {['一', '二', '三', '四', '五', '六', '日'].map((name) => (
          <span
            key={name}
            className="diary-calendar-weekday"
            aria-hidden="true"
          >
            {name}
          </span>
        ))}
        {monthGrid(month).map((day, index) => {
          if (!day)
            // biome-ignore lint/suspicious/noArrayIndexKey: blanks have no other identity.
            return <span key={`blank-${index}`} />;
          const entry = byDay.get(day);
          const cover = entry && diaryCover(entry);
          return (
            <button
              key={day}
              type="button"
              className={`${entry ? 'written' : ''}${day === today ? ' today' : ''}`}
              disabled={day > today}
              aria-label={`${Number(day.slice(5, 7))} 月 ${Number(day.slice(8))} 日${entry ? '，已寫' : ''}`}
              onClick={() => onOpenDay(day)}
            >
              {cover && <img src={cover} alt="" loading="lazy" />}
              <b>{Number(day.slice(8))}</b>
            </button>
          );
        })}
      </div>
      <ul className="diary-rows diary-recap-rows">
        {entries.length > 0 && (
          <li>
            <button
              type="button"
              onClick={() =>
                setStory({
                  title: `${month.slice(0, 4)} 年 ${Number(month.slice(5))} 月`,
                  entries,
                })
              }
            >
              <Play size={18} aria-hidden="true" />
              <span className="diary-row-main">
                <strong>{Number(month.slice(5))} 月回顧</strong>
                <small>{statsTail(entries)}</small>
              </span>
              <span className="diary-row-value">{entries.length} 天</span>
              <ChevronRight size={16} aria-hidden="true" />
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            onClick={() => {
              const year = month.slice(0, 4);
              fetchJson<{ entries: DiaryEntry[] }>(
                `/api/workspace/daily/range?workspace=${encodeURIComponent(workspaceId)}&from=${year}-01-01&to=${year}-12-31`
              )
                .then(
                  (data) =>
                    data.entries.length &&
                    setStory({ title: `${year} 年`, entries: data.entries })
                )
                .catch(() => {});
            }}
          >
            <Play size={18} aria-hidden="true" />
            <span className="diary-row-main">
              <strong>{month.slice(0, 4)} 年回顧</strong>
              <small>總結卡＋每天一張照片</small>
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      </ul>
      {story && (
        <DiaryStory
          entries={story.entries}
          label={`${story.title}回顧`}
          recap={story.title}
          onOpenDay={onOpenDay}
          onClose={() => setStory(undefined)}
        />
      )}
    </div>
  );
}

/** The days, oldest first, that carry `#tag` in their text. */
export function highlightEntries(entries: DiaryEntry[], tag: string) {
  const wanted = tag.toLowerCase();
  return entries
    .filter((entry) => diaryTags(entry.markdown).includes(wanted))
    .sort((a, b) => a.day.localeCompare(b.day));
}
