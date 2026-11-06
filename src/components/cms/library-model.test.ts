import { describe, expect, it } from 'vitest';
import {
  type LibraryPage,
  type LibraryQuery,
  libraryRows,
  libraryTags,
  recordVisit,
} from './library-model';

const page = (id: string, extra: Partial<LibraryPage> = {}): LibraryPage => ({
  id,
  title: id,
  path: `${id}.mdx`,
  workspaceId: 'w1',
  modifiedAt: '2026-11-01T00:00:00Z',
  ...extra,
});
const pages = [
  page('Alpha', {
    favorite: true,
    tags: ['rust'],
    modifiedAt: '2026-11-03T00:00:00Z',
  }),
  page('Beta', {
    published: true,
    tags: 'blog',
    modifiedAt: '2026-11-05T00:00:00Z',
  }),
  page('Gamma', { workspaceId: 'w2', tags: ['rust', 'blog'] }),
  page('Gone', { deletedAt: '2026-11-02T00:00:00Z', favorite: true }),
];
const query = (patch: Partial<LibraryQuery> = {}): LibraryQuery => ({
  tab: 'all',
  search: '',
  workspace: '',
  tag: '',
  sort: 'manual',
  ...patch,
});
const ids = (rows: LibraryPage[]) => rows.map((row) => row.id);

describe('libraryRows', () => {
  it('filters by tab and never shows trashed pages', () => {
    expect(ids(libraryRows(pages, {}, query()))).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);
    expect(ids(libraryRows(pages, {}, query({ tab: 'favorites' })))).toEqual([
      'Alpha',
    ]);
    expect(ids(libraryRows(pages, {}, query({ tab: 'private' })))).toEqual([
      'Alpha',
      'Gamma',
    ]);
    expect(ids(libraryRows(pages, {}, query({ tab: 'published' })))).toEqual([
      'Beta',
    ]);
  });

  it('recents use last visit order by default', () => {
    const visited = {
      Gamma: '2026-11-06T02:00:00Z',
      Alpha: '2026-11-06T01:00:00Z',
    };
    expect(ids(libraryRows(pages, visited, query({ tab: 'recents' })))).toEqual(
      ['Gamma', 'Alpha']
    );
  });

  it('searches titles, filters workspace and tag, and sorts', () => {
    expect(ids(libraryRows(pages, {}, query({ search: 'AL' })))).toEqual([
      'Alpha',
    ]);
    expect(ids(libraryRows(pages, {}, query({ workspace: 'w2' })))).toEqual([
      'Gamma',
    ]);
    expect(ids(libraryRows(pages, {}, query({ tag: 'blog' })))).toEqual([
      'Beta',
      'Gamma',
    ]);
    expect(ids(libraryRows(pages, {}, query({ sort: 'edited' })))).toEqual([
      'Beta',
      'Alpha',
      'Gamma',
    ]);
    expect(ids(libraryRows(pages, {}, query({ sort: 'title' })))).toEqual([
      'Alpha',
      'Beta',
      'Gamma',
    ]);
  });
});

it('collects tags by use and keeps a bounded visit log', () => {
  expect(libraryTags(pages)).toEqual(['blog', 'rust']);
  let visited: Record<string, string> = {};
  for (let i = 0; i < 5; i++)
    visited = recordVisit(visited, `p${i}`, `2026-11-06T00:00:0${i}Z`, 3);
  expect(Object.keys(visited)).toEqual(['p4', 'p3', 'p2']);
});
