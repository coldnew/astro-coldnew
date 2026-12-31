// @ts-check
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */
import { diaryToday, isValidDay } from '../../src/lib/date-mention.ts';
import {
  blankDay,
  dailyTemplateOf as dailyTemplate,
  isBlankDay,
  monthDays,
  rangeEntries,
  sameDayEntries,
  searchEntries,
  tagCounts,
  writtenEntries,
} from '../../src/lib/diary-queries.ts';
import {
  DIARY_SUMMARY_INSTRUCTION,
  diaryWords,
  diaryWordsHash,
  parseDiarySummary,
} from '../../src/lib/diary-summary.ts';
import { ContentError } from './content-errors.mjs';

const ROOT_TITLE = '每日筆記';

/**
 * Daily notes are ordinary pages titled by their day, with frontmatter
 * `daily: YYYY-MM-DD`, under one 「每日筆記」 page per workspace (marked
 * `dailyRoot: true`). A template page with `dailyTemplate: true` fills new
 * days. Requests for the same day are serialized so it is created once.
 *
 * @param {{ store: Pick<ContentStore, 'list' | 'read' | 'trash' | 'purge'>, save: (payload: NotePayload) => Promise<StoredPage> }} options
 */
export function createDailyNotes({ store, save }) {
  /** @type {Map<string, ReturnType<typeof create>>} */
  const pending = new Map();
  /**
   * @param {unknown} workspaceId
   * @param {string} day
   */
  async function open(workspaceId, day) {
    if (!isValidDay(day)) throw new ContentError('Invalid day', 400);
    const key = `${workspaceId}:${day}`;
    if (!pending.has(key))
      pending.set(
        key,
        create(workspaceId, day).finally(() => pending.delete(key))
      );
    // Set just above when missing.
    return /** @type {ReturnType<typeof create>} */ (pending.get(key));
  }
  /**
   * @param {unknown} workspaceId
   * @param {string} day
   * @returns {Promise<{ page: StoredPage, created: boolean, blank: boolean }>}
   */
  async function create(workspaceId, day) {
    const pages = (await store.list()).filter(
      (page) => !page.deletedAt && page.workspaceId === workspaceId
    );
    const template = dailyTemplate(pages);
    const existing = pages.find((page) => page.frontmatter.daily === day);
    if (existing)
      return {
        page: existing,
        created: false,
        blank: isBlankDay(existing.markdown, template, day),
      };
    const root = await rootOf(pages, workspaceId);
    const markdown = blankDay(template, day, diaryToday());
    const page = await save({
      frontmatter: {
        title: day,
        workspaceId,
        daily: day,
        parentId: root.id,
        ...(typeof template?.frontmatter.icon === 'string'
          ? { icon: template.frontmatter.icon }
          : {}),
      },
      markdown,
    });
    return { page, created: true, blank: true };
  }
  /**
   * @param {StoredPage[]} pages
   * @param {unknown} workspaceId
   */
  async function rootOf(pages, workspaceId) {
    return (
      pages.find((page) => page.frontmatter.dailyRoot === true) ??
      save({
        frontmatter: {
          title: ROOT_TITLE,
          workspaceId,
          dailyRoot: true,
          icon: '📅',
        },
        markdown: '',
      })
    );
  }

  /**
   * The year's 年度回顧: one page per year (frontmatter `yearReview: 2026`)
   * beside the days, opened or created on demand. Never one for a year to come.
   *
   * @param {unknown} workspaceId
   * @param {number} year
   * @param {number} thisYear
   */
  async function openYear(workspaceId, year, thisYear) {
    if (!Number.isInteger(year) || year < 1000 || year > thisYear)
      throw new ContentError('Invalid year', 400);
    const key = `${workspaceId}:year:${year}`;
    if (!pending.has(key))
      pending.set(
        key,
        (async () => {
          const pages = (await store.list()).filter(
            (page) => !page.deletedAt && page.workspaceId === workspaceId
          );
          const existing = pages.find(
            (page) => page.frontmatter.yearReview === year
          );
          if (existing) return { page: existing, created: false, blank: false };
          const root = await rootOf(pages, workspaceId);
          const page = await save({
            frontmatter: {
              title: `${year} 年度回顧`,
              workspaceId,
              yearReview: year,
              parentId: root.id,
              icon: '🎆',
            },
            markdown: '',
          });
          return { page, created: true, blank: true };
        })().finally(() => pending.delete(key))
      );
    // Set just above when missing.
    return /** @type {ReturnType<typeof create>} */ (pending.get(key));
  }

  /**
   * Days with a daily note in a month (`2026-11`).
   *
   * @param {unknown} workspaceId
   * @param {string} value
   */
  async function month(workspaceId, value) {
    if (!/^\d{4}-\d{2}$/.test(value))
      throw new ContentError('Invalid month', 400);
    return monthDays(await store.list(), workspaceId, value);
  }

  /**
   * This workspace's daily notes with something written, newest day first.
   * A day only opened (an empty body) does not count as written.
   *
   * @param {unknown} workspaceId
   */
  async function written(workspaceId) {
    return writtenEntries(await store.list(), workspaceId);
  }

  /**
   * Written entries from `from` to `to` (both `YYYY-MM-DD`, inclusive), newest
   * first: the diary's 回顧 by week, month or year.
   *
   * @param {unknown} workspaceId
   * @param {string} from
   * @param {string} to
   */
  async function range(workspaceId, from, to) {
    if (!isValidDay(from) || !isValidDay(to))
      throw new ContentError('Invalid day', 400);
    return rangeEntries(await written(workspaceId), from, to);
  }

  /**
   * Written entries containing `query` (case ignored), newest first, at most
   * 200: the diary's search, grouped by year in the app.
   *
   * @param {unknown} workspaceId
   * @param {unknown} query
   */
  async function search(workspaceId, query) {
    return searchEntries(await written(workspaceId), query);
  }

  /**
   * Every `#tag` written in this workspace's diary with the number of days
   * it appears on, most used first.
   *
   * @param {unknown} workspaceId
   */
  async function tags(workspaceId) {
    return tagCounts(await written(workspaceId));
  }

  /**
   * The same date (`12-24`) in every year written, newest first: the diary's
   * past-years strip and 那年今日.
   *
   * @param {unknown} workspaceId
   * @param {string} monthDay
   */
  async function sameDay(workspaceId, monthDay) {
    if (!/^\d{2}-\d{2}$/.test(monthDay))
      throw new ContentError('Invalid date', 400);
    return sameDayEntries(await written(workspaceId), monthDay);
  }

  /**
   * Removes past days left empty (opened but never written, or only the daily
   * template), so the diary lists days that hold something. `keep` is the day
   * being opened. Pages under a day and its attachment folder are left alone.
   * shortcut: an empty day open unsaved in another window is removed too; its
   * next save fails and keeps the local draft. Add an edit time if that bites.
   *
   * @param {unknown} workspaceId
   * @param {string} today
   * @param {string} [keep]
   */
  async function prune(workspaceId, today, keep) {
    const pages = (await store.list()).filter(
      (page) => !page.deletedAt && page.workspaceId === workspaceId
    );
    const template = dailyTemplate(pages);
    const parents = new Set(pages.map((page) => page.frontmatter.parentId));
    /** @type {string[]} */
    const removed = [];
    for (const page of pages) {
      const day = page.frontmatter.daily;
      if (typeof day !== 'string' || day >= today || day === keep) continue;
      if (parents.has(page.id)) continue;
      if (!isBlankDay(page.markdown, template, day)) continue;
      try {
        const trashed = await store.trash({
          path: page.path,
          revision: page.revision,
        });
        await store.purge({ path: page.path, revision: trashed.revision });
        removed.push(day);
      } catch {
        // Changed meanwhile: written to after all, keep it.
      }
    }
    return removed;
  }
  /**
   * Adds photos already in the day's folder to the end of that day, making
   * the day if it has no entry yet. Retries once if the page changed meanwhile.
   *
   * @param {unknown} workspaceId
   * @param {string} day
   * @param {string[]} urls relative links into the day's folder
   * @returns {Promise<StoredPage>}
   */
  async function addPhotos(workspaceId, day, urls, retry = true) {
    const { page } = await open(workspaceId, day);
    const photos = urls.map((url) => `![](${url})`).join('\n\n');
    try {
      return await save({
        path: page.path,
        revision: page.revision,
        frontmatter: {},
        markdown: `${page.markdown.trimEnd()}${page.markdown.trim() ? '\n\n' : ''}${photos}\n`,
      });
    } catch (error) {
      if (retry && /** @type {{ status?: number }} */ (error)?.status === 409)
        return addPhotos(workspaceId, day, urls, false);
      throw error;
    }
  }
  /** @type {Map<string, Promise<unknown>>} */
  const appending = new Map();
  /**
   * 日記 chat: adds `HH:MM text` and photos to the end of a day, creating the
   * day first. Add-only and queued per day, so messages sent at once from two
   * devices both land. A message already there (a retried send) is not added
   * again.
   *
   * @param {unknown} workspaceId
   * @param {string} day
   * @param {{ time: string, text: string, urls: string[], today: string }} message
   * @returns {Promise<{ page: StoredPage, added: boolean }>}
   */
  function append(workspaceId, day, { time, text, urls, today }) {
    if (!isValidDay(day)) throw new ContentError('Invalid day', 400);
    if (day > today) throw new ContentError('還沒到的日子不能寫', 400);
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
      throw new ContentError('Invalid time', 400);
    const block = [
      text ? `${time} ${text}` : time,
      ...urls.map((url) => `![](${url})`),
    ].join('\n\n');
    const key = `${workspaceId}:${day}`;
    const run = (appending.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const { page } = await open(workspaceId, day);
        const body = page.markdown.trimEnd();
        if (`\n\n${body}\n\n`.includes(`\n\n${block}\n\n`))
          return { page, added: false };
        const saved = await save({
          path: page.path,
          revision: page.revision,
          frontmatter: {},
          markdown: `${body}${body ? '\n\n' : ''}${block}\n`,
        });
        return { page: saved, added: true };
      });
    appending.set(key, run);
    void run
      .finally(() => appending.get(key) === run && appending.delete(key))
      .catch(() => {});
    return run;
  }
  /** @param {unknown} workspaceId @param {string} path */
  async function readDay(workspaceId, path) {
    const page = await store.read(path);
    if (
      page.frontmatter?.deletedAt ||
      typeof page.frontmatter.daily !== 'string' ||
      page.workspaceId !== workspaceId
    )
      throw new ContentError('找不到這一天', 404);
    return page;
  }
  /**
   * 整理這一天: a preview from the private model; nothing is written.
   * @param {unknown} workspaceId
   * @param {string} path
   * @param {string} revision the revision the reader saw
   * @param {(payload: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }>} generate
   * @param {AbortSignal} [signal]
   */
  async function summarize(workspaceId, path, revision, generate, signal) {
    const page = await readDay(workspaceId, path);
    if (page.revision !== revision)
      throw new ContentError('這一天已變更，請重新整理', 409);
    const words = diaryWords(page.markdown);
    if (!words) throw new ContentError('這一天還沒有內容', 400);
    const { text } = await generate(
      {
        use: 'finance',
        instruction: DIARY_SUMMARY_INSTRUCTION,
        context: words,
      },
      signal
    );
    const result = parseDiarySummary(text, words);
    if (!result.summary)
      throw new ContentError('模型沒有給出整理結果，請再試一次', 502);
    return { ...result, summaryRevision: diaryWordsHash(page.markdown) };
  }
  /**
   * Saves a previewed summary to frontmatter; the writing itself is untouched.
   * @param {unknown} workspaceId
   * @param {string} path
   * @param {{ summary: string, title: string, quote: string, followUp: string, summaryRevision: string }} fields
   */
  async function saveSummary(workspaceId, path, fields) {
    const page = await readDay(workspaceId, path);
    if (diaryWordsHash(page.markdown) !== fields.summaryRevision)
      throw new ContentError('這一天在整理之後又改過了，請重新整理', 409);
    return save({
      path,
      revision: page.revision,
      frontmatter: {
        summary: fields.summary,
        summaryTitle: fields.title,
        summaryQuote: fields.quote,
        followUp: fields.followUp,
        summaryRevision: fields.summaryRevision,
      },
      markdown: page.markdown,
    });
  }
  /**
   * The nightly summary (DIARY-AI02): each diary workspace's `day` that has
   * words and no summary, or one older than the words, is summarized and
   * saved. One failure is reported and the others still run.
   * @param {unknown[]} workspaceIds the diary workspaces
   * @param {string} day
   * @param {(payload: Record<string, unknown>, signal?: AbortSignal) => Promise<{ text: string }>} generate
   * @param {(error: unknown, path: string) => void} onError
   */
  async function summarizeDue(workspaceIds, day, generate, onError) {
    const due = (await store.list()).filter(
      (page) =>
        !page.deletedAt &&
        page.frontmatter.daily === day &&
        workspaceIds.includes(page.workspaceId) &&
        diaryWords(page.markdown) &&
        page.frontmatter.summaryRevision !== diaryWordsHash(page.markdown)
    );
    const done = [];
    for (const page of due) {
      try {
        const preview = await summarize(
          page.workspaceId,
          page.path,
          page.revision,
          generate
        );
        await saveSummary(page.workspaceId, page.path, preview);
        done.push(page.path);
      } catch (error) {
        onError(error, page.path);
      }
    }
    return done;
  }
  /**
   * Yesterday and today in a few lines for 陪伴 (COMP09): the saved summary
   * (or the start of the words) and the open to-dos. Read only.
   * @param {unknown} workspaceId
   * @param {string} today `YYYY-MM-DD`
   */
  async function digest(workspaceId, today) {
    const date = new Date(`${today}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() - 1);
    const days = [date.toISOString().slice(0, 10), today];
    /** @type {[string, string][]} */
    const lines = [];
    for (const page of await store.list()) {
      const day = page.frontmatter?.daily;
      if (
        page.workspaceId !== workspaceId ||
        page.frontmatter?.deletedAt ||
        typeof day !== 'string' ||
        !days.includes(day)
      )
        continue;
      const summary =
        typeof page.frontmatter.summary === 'string'
          ? page.frontmatter.summary
          : diaryWords(page.markdown).slice(0, 300);
      const todos = [...page.markdown.matchAll(/^\s*[-*] \[ \] (.+)$/gm)]
        .map((match) => match[1].trim())
        .slice(0, 10);
      if (!summary && !todos.length) continue;
      lines.push([
        day,
        `${day === today ? '今天' : '昨天'}（${day}）：${summary || '（沒寫內容）'}${todos.length ? `\n  還沒做的事：${todos.join('；')}` : ''}`,
      ]);
    }
    return lines
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, line]) => line)
      .join('\n');
  }
  return {
    digest,
    written,
    summarizeDue,
    summarize,
    saveSummary,
    append,
    open,
    openYear,
    month,
    sameDay,
    search,
    tags,
    range,
    prune,
    addPhotos,
  };
}
