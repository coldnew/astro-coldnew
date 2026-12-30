import { dayString, isValidDay } from './date-mention';
import { diaryTags } from './diary-tags';
import { instantiateTemplate } from './templates';

/**
 * The diary's lookups over a workspace's pages. The server answers them from
 * its files; offline the phone answers them from its copy of the pages, so
 * 回顧, 日曆, 搜尋 and 那年今日 read the same everywhere.
 */
export type DiaryPage = {
  id: string;
  path: string;
  workspaceId: unknown;
  markdown: string;
  frontmatter: Record<string, unknown>;
  deletedAt?: unknown;
};

export type DiaryEntry = {
  day: string;
  path: string;
  id: string;
  markdown: string;
  updatedAt?: string;
  diaryCover?: string;
  /** 整理這一天's result (frontmatter), when the day has one. */
  summary?: string;
  summaryTitle?: string;
  summaryQuote?: string;
  followUp?: string;
};

const inWorkspace = (pages: DiaryPage[], workspaceId: unknown) =>
  pages.filter((page) => !page.deletedAt && page.workspaceId === workspaceId);

/** The workspace's template for new days, if it has one. */
export const dailyTemplateOf = (pages: DiaryPage[]) =>
  pages.find(
    (page) =>
      page.frontmatter.template === true &&
      page.frontmatter.dailyTemplate === true
  );

/**
 * A new day's text: the daily template filled in for that date, or nothing.
 * Noon keeps the weekday right whatever the time zone.
 */
export function blankDay(
  template: DiaryPage | undefined,
  day: string,
  /** Given: a day more than one day back starts with BACKFILL_NOTE. */
  today?: string
) {
  const [y, m, d] = day.split('-').map(Number);
  const body = template
    ? instantiateTemplate(template.markdown, new Date(y, m - 1, d, 12))
    : '';
  // Yesterday is still remembered; anything older is written after the fact.
  const late = today && dayString(new Date(y, m - 1, d + 1, 12)) < today;
  if (!late) return body;
  return body ? `${BACKFILL_NOTE}\n\n${body}` : `${BACKFILL_NOTE}\n`;
}

/** The note on a day written after the fact, more than a day late. */
export const BACKFILL_NOTE =
  '> [!WARNING]\n> 這是事後回顧補寫的日記，記憶不一定精準。';

/** A day holding only its blank text, with or without the 補寫 note. */
export function isBlankDay(
  markdown: string,
  template: DiaryPage | undefined,
  day: string
) {
  const body = markdown.trim().replace(BACKFILL_NOTE, '').trim();
  return body === '' || body === blankDay(template, day).trim();
}

const summaryOf = (frontmatter: Record<string, unknown>) =>
  Object.fromEntries(
    (['summary', 'summaryTitle', 'summaryQuote', 'followUp'] as const).flatMap(
      (key) =>
        typeof frontmatter[key] === 'string' && frontmatter[key]
          ? [[key, frontmatter[key]]]
          : []
    )
  ) as Pick<
    DiaryEntry,
    'summary' | 'summaryTitle' | 'summaryQuote' | 'followUp'
  >;

/** Days with something written, newest first; a day only opened does not count. */
export function writtenEntries(
  pages: DiaryPage[],
  workspaceId: unknown
): DiaryEntry[] {
  const template = dailyTemplateOf(pages);
  return inWorkspace(pages, workspaceId)
    .filter(
      (page) =>
        typeof page.frontmatter.daily === 'string' &&
        isValidDay(page.frontmatter.daily) &&
        // Opened but not written (template or 補寫 note only) does not count.
        !isBlankDay(page.markdown, template, page.frontmatter.daily)
    )
    .map((page) => ({
      day: page.frontmatter.daily as string,
      path: page.path,
      id: page.id,
      markdown: page.markdown,
      updatedAt:
        typeof page.frontmatter.updatedAt === 'string'
          ? page.frontmatter.updatedAt
          : undefined,
      diaryCover:
        typeof page.frontmatter.diaryCover === 'string'
          ? page.frontmatter.diaryCover
          : undefined,
      ...summaryOf(page.frontmatter),
    }))
    .sort((a, b) => b.day.localeCompare(a.day));
}

/** Days with a daily note in a month (`2026-11`), oldest first. */
export function monthDays(
  pages: DiaryPage[],
  workspaceId: unknown,
  month: string
) {
  return inWorkspace(pages, workspaceId)
    .filter(
      (page) =>
        typeof page.frontmatter.daily === 'string' &&
        page.frontmatter.daily.startsWith(`${month}-`)
    )
    .map((page) => ({
      day: page.frontmatter.daily as string,
      path: page.path,
      id: page.id,
    }))
    .sort((a, b) => a.day.localeCompare(b.day));
}

/** Written days from `from` to `to` (both inclusive), newest first. */
export const rangeEntries = (written: DiaryEntry[], from: string, to: string) =>
  written.filter((entry) => entry.day >= from && entry.day <= to);

/** The same date (`12-24`) in every year written, newest first. */
export const sameDayEntries = (written: DiaryEntry[], monthDay: string) =>
  written.filter((entry) => entry.day.endsWith(`-${monthDay}`));

/**
 * Written days matching every word, at most 200: `#旅行` a tag, `2024` the
 * year or the words, anything else the words (`#旅行 京都 2024`).
 */
export function searchEntries(written: DiaryEntry[], query: unknown) {
  const tokens = String(query ?? '')
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return [];
  return written
    .filter((entry) => {
      // Words only: not a photo's file name or alt text.
      const text = entry.markdown
        .replace(/<NoteImage\b[^>]*>|!\[[^\]]*\]\([^)]*\)/g, '')
        .toLowerCase();
      const tags = diaryTags(text);
      return tokens.every((token) =>
        token.startsWith('#') && token.length > 1
          ? tags.includes(token.slice(1))
          : /^\d{4}$/.test(token)
            ? entry.day.startsWith(`${token}-`) || text.includes(token)
            : text.includes(token)
      );
    })
    .slice(0, 200);
}

/** Every `#tag` with the number of days it appears on, most used first. */
export function tagCounts(written: DiaryEntry[]) {
  const counts = new Map<string, number>();
  for (const entry of written)
    for (const tag of new Set(diaryTags(entry.markdown)))
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .map(([tag, days]) => ({ tag, days }))
    .sort((a, b) => b.days - a.days || a.tag.localeCompare(b.tag));
}

type PageSummaryLike = {
  id: string;
  workspaceId?: unknown;
  deletedAt?: unknown;
  frontmatter?: Record<string, unknown>;
};

/** The days that have a diary page in this workspace (trash left out). */
export function diaryDaysIn(pages: PageSummaryLike[], workspaceId: unknown) {
  return pages.flatMap((page) =>
    page.workspaceId === workspaceId &&
    !page.deletedAt &&
    typeof page.frontmatter?.daily === 'string'
      ? [page.frontmatter.daily]
      : []
  );
}

/** The year reviews in this workspace (trash left out). */
export function yearReviewsIn(pages: PageSummaryLike[], workspaceId: unknown) {
  return pages.flatMap((page) =>
    page.workspaceId === workspaceId &&
    !page.deletedAt &&
    typeof page.frontmatter?.yearReview === 'number'
      ? [{ year: page.frontmatter.yearReview, id: page.id }]
      : []
  );
}
