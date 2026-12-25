// @ts-check
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */
import { isValidDay } from '../../src/lib/date-mention.ts';
import { diaryTags } from '../../src/lib/diary-tags.ts';
import { instantiateTemplate } from '../../src/lib/templates.ts';
import { ContentError } from './content-errors.mjs';

const ROOT_TITLE = '每日筆記';

/** @param {StoredPage[]} pages */
const dailyTemplate = (pages) =>
  pages.find(
    (page) =>
      page.frontmatter.template === true &&
      page.frontmatter.dailyTemplate === true
  );

/**
 * A new day's text: the daily template filled in for that date, or nothing.
 * Noon keeps the weekday right whatever the server's time zone.
 *
 * @param {StoredPage | undefined} template
 * @param {string} day
 */
function blankDay(template, day) {
  if (!template) return '';
  const [y, m, d] = day.split('-').map(Number);
  return instantiateTemplate(template.markdown, new Date(y, m - 1, d, 12));
}

/**
 * Daily notes are ordinary pages titled by their day, with frontmatter
 * `daily: YYYY-MM-DD`, under one 「每日筆記」 page per workspace (marked
 * `dailyRoot: true`). A template page with `dailyTemplate: true` fills new
 * days. Requests for the same day are serialized so it is created once.
 *
 * @param {{ store: Pick<ContentStore, 'list' | 'trash' | 'purge'>, save: (payload: NotePayload) => Promise<StoredPage> }} options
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
        blank: ['', blankDay(template, day).trim()].includes(
          existing.markdown.trim()
        ),
      };
    /** @type {StoredPage | undefined} */
    let root = pages.find((page) => page.frontmatter.dailyRoot === true);
    if (!root)
      root = await save({
        frontmatter: {
          title: ROOT_TITLE,
          workspaceId,
          dailyRoot: true,
          icon: '📅',
        },
        markdown: '',
      });
    const markdown = blankDay(template, day);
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
   * Days with a daily note in a month (`2026-11`).
   *
   * @param {unknown} workspaceId
   * @param {string} value
   */
  async function month(workspaceId, value) {
    if (!/^\d{4}-\d{2}$/.test(value))
      throw new ContentError('Invalid month', 400);
    return (await store.list())
      .filter(
        (page) =>
          !page.deletedAt &&
          page.workspaceId === workspaceId &&
          typeof page.frontmatter.daily === 'string' &&
          page.frontmatter.daily.startsWith(`${value}-`)
      )
      .map((page) => ({
        day: page.frontmatter.daily,
        path: page.path,
        id: page.id,
      }))
      .sort((a, b) => a.day.localeCompare(b.day));
  }
  /**
   * This workspace's daily notes with something written, newest day first.
   * A day only opened (an empty body) does not count as written.
   *
   * @param {unknown} workspaceId
   */
  async function written(workspaceId) {
    return (await store.list())
      .filter(
        (page) =>
          !page.deletedAt &&
          page.workspaceId === workspaceId &&
          typeof page.frontmatter.daily === 'string' &&
          isValidDay(page.frontmatter.daily) &&
          page.markdown.trim() !== ''
      )
      .map((page) => ({
        day: /** @type {string} */ (page.frontmatter.daily),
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
      }))
      .sort((a, b) => b.day.localeCompare(a.day));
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
    return (await written(workspaceId)).filter(
      (entry) => entry.day >= from && entry.day <= to
    );
  }
  /**
   * Written entries containing `query` (case ignored), newest first, at most
   * 200: the diary's search, grouped by year in the app.
   *
   * @param {unknown} workspaceId
   * @param {unknown} query
   */
  async function search(workspaceId, query) {
    const tokens = String(query ?? '')
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (!tokens.length) return [];
    return (await written(workspaceId))
      .filter((entry) => {
        // Words only: not a photo's file name or alt text.
        const text = entry.markdown
          .replace(/<NoteImage\b[^>]*>|!\[[^\]]*\]\([^)]*\)/g, '')
          .toLowerCase();
        const tags = diaryTags(text);
        // Every token must match: `#旅行` a tag, `2024` the year or the
        // words, anything else the words (`#旅行 京都 2024`).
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
  /**
   * Every `#tag` written in this workspace's diary with the number of days
   * it appears on, most used first.
   *
   * @param {unknown} workspaceId
   */
  async function tags(workspaceId) {
    /** @type {Map<string, number>} */
    const counts = new Map();
    for (const entry of await written(workspaceId))
      for (const tag of new Set(diaryTags(entry.markdown)))
        counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts]
      .map(([tag, days]) => ({ tag, days }))
      .sort((a, b) => b.days - a.days || a.tag.localeCompare(b.tag));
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
    return (await written(workspaceId)).filter((entry) =>
      entry.day.endsWith(`-${monthDay}`)
    );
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
      const body = page.markdown.trim();
      if (body !== '' && body !== blankDay(template, day).trim()) continue;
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
  return { open, month, sameDay, search, tags, range, prune, addPhotos };
}
