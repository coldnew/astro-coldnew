// @ts-check
import { seriesCategory } from '../../src/lib/blog-taxonomy.mjs';
import { comparePages } from '../content/page-position.mjs';

/**
 * @typedef {{ id: string, path: string, title?: string, parentId?: string,
 *   order?: number, position?: unknown, deletedAt?: string,
 *   frontmatter?: Record<string, unknown> }} SeriesPage
 */

/**
 * Where a page sits in a series: its parent page marks the series with
 * `seriesSlug`, and the chapter number is the page's place among its live
 * siblings, so the page tree is the one place the order is kept.
 *
 * @param {SeriesPage[]} pages every page of the workspace store
 * @param {SeriesPage} page
 */
export function seriesPlace(pages, page) {
  // A page read on its own has no `parentId` field; the listed one does.
  const listed = pages.find((item) => item.path === page.path) ?? page;
  const parent = listed.parentId
    ? pages.find((item) => item.id === listed.parentId && !item.deletedAt)
    : undefined;
  const slug = parent?.frontmatter?.seriesSlug;
  if (!parent || typeof slug !== 'string' || !slug.trim()) return null;
  const chapters = pages
    .filter((item) => item.parentId === parent.id && !item.deletedAt)
    .sort(comparePages);
  const fixed = parent.frontmatter?.seriesCategory;
  return {
    series: slug.trim(),
    seriesOrder: chapters.findIndex((item) => item.path === listed.path) + 1,
    // The public category the chapters list under; a known series keeps its
    // existing name so its /categories/ address never changes.
    category:
      (typeof fixed === 'string' && fixed.trim()) ||
      seriesCategory(slug.trim()) ||
      parent.title ||
      '',
    title: parent.title || '',
    pageId: parent.id,
  };
}

/**
 * Publish settings with the series fields taken from the page tree. A
 * category is only filled in when the article has none yet.
 *
 * @param {ReturnType<typeof seriesPlace>} place
 * @param {Record<string, unknown>} settings
 * @param {Record<string, unknown>} previous the last public metadata
 * @param {Record<string, unknown>} frontmatter the note's own frontmatter
 */
export function withSeries(place, settings, previous = {}, frontmatter = {}) {
  if (!place) return settings;
  const hasCategory = [settings, previous, frontmatter].some(
    (source) => source.category != null && source.category !== ''
  );
  return {
    ...settings,
    series: place.series,
    seriesOrder: place.seriesOrder,
    ...(hasCategory || !place.category ? {} : { category: place.category }),
  };
}
