// @ts-check
/** @import { ContentStore, NotePayload, StoredPage } from './note-types' */
import { isValidDay } from '../../src/lib/date-mention.ts';
import { instantiateTemplate } from '../../src/lib/templates.ts';
import { ContentError } from './content-errors.mjs';

const ROOT_TITLE = '每日筆記';

/**
 * Daily notes are ordinary pages titled by their day, with frontmatter
 * `daily: YYYY-MM-DD`, under one 「每日筆記」 page per workspace (marked
 * `dailyRoot: true`). A template page with `dailyTemplate: true` fills new
 * days. Requests for the same day are serialized so it is created once.
 *
 * @param {{ store: Pick<ContentStore, 'list'>, save: (payload: NotePayload) => Promise<StoredPage> }} options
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
   * @returns {Promise<{ page: StoredPage, created: boolean }>}
   */
  async function create(workspaceId, day) {
    const pages = (await store.list()).filter(
      (page) => !page.deletedAt && page.workspaceId === workspaceId
    );
    const existing = pages.find((page) => page.frontmatter.daily === day);
    if (existing) return { page: existing, created: false };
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
    const template = pages.find(
      (page) =>
        page.frontmatter.template === true &&
        page.frontmatter.dailyTemplate === true
    );
    // Noon keeps the weekday right whatever the server's time zone.
    const [y, m, d] = day.split('-').map(Number);
    const markdown = template
      ? instantiateTemplate(template.markdown, new Date(y, m - 1, d, 12))
      : '';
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
    return { page, created: true };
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
      }))
      .sort((a, b) => b.day.localeCompare(a.day));
  }
  /**
   * Written entries containing `query` (case ignored), newest first, at most
   * 200: the diary's search, grouped by year in the app.
   *
   * @param {unknown} workspaceId
   * @param {unknown} query
   */
  async function search(workspaceId, query) {
    const needle = String(query ?? '')
      .trim()
      .toLowerCase();
    if (!needle) return [];
    return (await written(workspaceId))
      .filter((entry) =>
        // Words only: not a photo's file name or alt text.
        entry.markdown
          .replace(/<NoteImage\b[^>]*>|!\[[^\]]*\]\([^)]*\)/g, '')
          .toLowerCase()
          .includes(needle)
      )
      .slice(0, 200);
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
   * How many years each date (`12-24`) has an entry: the diary's year rings.
   *
   * @param {unknown} workspaceId
   */
  async function rings(workspaceId) {
    /** @type {Record<string, number>} */
    const counts = {};
    for (const { day } of await written(workspaceId)) {
      const key = day.slice(5);
      counts[key] = (counts[key] ?? 0) + 1;
    }
    return counts;
  }
  return { open, month, sameDay, rings, search };
}
