import { expect, it } from 'vitest';
import { homeSections } from './home-sections';
import type { PostSummary } from './post-values';
import type { PagePublication } from './publication-status';

const page = (id: string, modifiedAt: string, extra: object = {}) =>
  ({ id, path: `${id}.mdx`, title: id, modifiedAt, ...extra }) as PostSummary;
const pub = (state: string, date: string) =>
  ({ state, url: '/', publishedAt: date, date }) as PagePublication;

it('splits a blog into drafts, waiting posts, series and the newest public posts', () => {
  const pages = [
    page('draft-old', '2026-01-01'),
    page('draft-new', '2026-12-20'),
    page('trashed', '2026-12-24', { deletedAt: '2026-12-24' }),
    page('live-a', '2026-12-01'),
    page('live-b', '2026-12-02'),
    page('edited', '2026-12-23'),
    page('series', '2026-12-25', { frontmatter: { seriesSlug: 's' } }),
    page('ch-1', '2026-01-05', { parentId: 'series' }),
    page('ch-2', '2026-01-06', { parentId: 'series' }),
    page('series-new', '2026-12-25', { frontmatter: { seriesSlug: 't' } }),
    page('ch-3', '2026-01-07', { parentId: 'series-new' }),
  ];
  const publications = {
    'live-a': pub('live', '2025-06-01'),
    'live-b': pub('live', '2026-03-01'),
    edited: pub('pending', '2026-11-30'),
    'ch-1': pub('live', '2016-01-01'),
    'ch-2': pub('live', '2016-02-01'),
    'ch-3': pub('live', '2020-01-01'),
  };
  const home = homeSections(pages, publications, new Date(2026, 11, 25), {
    drafts: 10,
    recent: 2,
  });
  expect(home.drafts.map((p) => p.id)).toEqual(['draft-new', 'draft-old']);
  expect(home.waiting.map((p) => p.id)).toEqual(['edited']);
  expect(home.series).toEqual([
    { page: pages[9], chapters: 1, latest: '2020-01-01' },
    { page: pages[6], chapters: 2, latest: '2016-02-01' },
  ]);
  expect(home.recent.map((p) => p.id)).toEqual(['edited', 'live-b']);
  expect([home.published, home.thisYear]).toEqual([6, 2]);
  expect(home.draftCount).toBe(2);
});
