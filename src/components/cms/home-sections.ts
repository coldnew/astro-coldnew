import type { PostSummary } from './post-values';
import type { PagePublication } from './publication-status';

export type HomeSections = {
  /** Unpublished drafts, last edited first. */
  drafts: PostSummary[];
  /** Published posts whose newest version is not live yet. */
  waiting: PostSummary[];
  series: { page: PostSummary; chapters: number; latest: string }[];
  /** Newest public posts by the date the site shows. */
  recent: PostSummary[];
  published: number;
  /** Every unpublished draft, not only the ones shown. */
  draftCount: number;
  thisYear: number;
};

const WAITING = new Set(['pending', 'deploying', 'failed']);

/** A blog workspace's home as a writing desk: what to write next, not every post (the 頁面 list has those). */
export function homeSections(
  pages: PostSummary[],
  publications: Record<string, PagePublication>,
  now = new Date(),
  limits = { drafts: 10, recent: 5 }
): HomeSections {
  const live = pages.filter((page) => !page.deletedAt);
  const isSeries = (page: PostSummary) => Boolean(page.frontmatter?.seriesSlug);
  const date = (page: PostSummary) => publications[page.id]?.date ?? '';
  const byEdit = (a: PostSummary, b: PostSummary) =>
    b.modifiedAt.localeCompare(a.modifiedAt);
  const posts = live.filter((page) => !isSeries(page) && publications[page.id]);
  const drafts = live
    .filter((page) => !isSeries(page) && !publications[page.id])
    .sort(byEdit);
  return {
    drafts: drafts.slice(0, limits.drafts),
    draftCount: drafts.length,
    waiting: posts
      .filter((page) => WAITING.has(publications[page.id].state))
      .sort(byEdit),
    series: live
      .filter(isSeries)
      .map((page) => {
        const chapters = live.filter((child) => child.parentId === page.id);
        return {
          page,
          chapters: chapters.length,
          latest: chapters.map(date).sort().at(-1) ?? '',
        };
      })
      .sort((a, b) => b.latest.localeCompare(a.latest)),
    recent: [...posts]
      .sort((a, b) => date(b).localeCompare(date(a)))
      .slice(0, limits.recent),
    published: posts.length,
    thisYear: posts.filter((page) =>
      date(page).startsWith(String(now.getFullYear()))
    ).length,
  };
}
