import { expect, test } from 'vitest';
import { answersOffline, offlineAnswer } from './offline-api';
import type { OfflinePage } from './offline-store';

const page = (id: string, path: string): OfflinePage => ({
  format: 1,
  id,
  workspaceId: 'personal',
  path,
  revision: `r-${id}`,
  title: `T ${id}`,
  markdown: `body ${id}`,
  frontmatter: { title: `T ${id}`, tags: ['a'], parentId: 'p' },
  html: '',
  savedAt: '2026-12-16T00:00:00.000Z',
  bytes: 1,
  omitted: 0,
  assets: [],
});
const pages = [page('1', 'personal/one.mdx'), page('2', 'personal/two.mdx')];

test('only reads of the page list, a page and workspaces fall back', () => {
  expect(answersOffline('/api/workspace/pages?markdown=0')).toBe(true);
  expect(answersOffline('/api/workspace/page?id=1')).toBe(true);
  expect(answersOffline('/api/workspace/workspaces')).toBe(true);
  expect(answersOffline('/api/workspace/page?id=1', { method: 'POST' })).toBe(
    false
  );
  expect(answersOffline('/api/cms/save')).toBe(false);
  expect(answersOffline('/api/workspace/pagesx')).toBe(false);
});

test('the mirror answers the list, one page by id and by path', () => {
  const list = offlineAnswer('/api/workspace/pages?markdown=0', pages);
  expect(list.posts.map((post: { id: string }) => post.id)).toEqual(['1', '2']);
  expect(list.posts[0]).toMatchObject({
    parentId: 'p',
    tags: ['a'],
    revision: 'r-1',
    // Quick search matches page text locally while offline.
    markdown: 'body 1',
  });
  expect(
    offlineAnswer('/api/workspace/pages?id=2&markdown=0', pages).posts
  ).toHaveLength(1);
  expect(offlineAnswer('/api/workspace/page?id=2', pages).post).toMatchObject({
    markdown: 'body 2',
    revision: 'r-2',
  });
  expect(
    offlineAnswer(
      `/api/workspace/page?path=${encodeURIComponent('personal/one.mdx')}`,
      pages
    ).post.id
  ).toBe('1');
  expect(
    offlineAnswer('/api/workspace/page?id=missing', pages)
  ).toBeUndefined();
});

test('offline, the diary reads its days from the copy on this device', () => {
  const day = (id: string, daily: string, markdown: string): OfflinePage => ({
    ...page(id, `personal/${daily}.mdx`),
    markdown,
    frontmatter: { title: daily, daily },
  });
  const diary = [
    day('a', '2025-12-24', '去京都 #旅行'),
    day('b', '2026-12-24', '在家 #冬天'),
    day('c', '2026-12-20', ''), // opened, never written
    { ...day('d', '2026-12-24', 'other'), workspaceId: 'blog' },
  ];
  const ask = (url: string) => offlineAnswer(url, diary);
  expect(answersOffline('/api/workspace/daily/range?workspace=personal')).toBe(
    true
  );
  expect(answersOffline('/api/workspace/daily', { method: 'POST' })).toBe(
    false
  );
  const days = (entries: { day: string }[]) => entries.map((e) => e.day);
  expect(
    days(
      ask(
        '/api/workspace/daily/range?workspace=personal&from=2026-01-01&to=2026-12-31'
      ).entries
    )
  ).toEqual(['2026-12-24']);
  expect(
    days(
      ask('/api/workspace/daily/same-day?workspace=personal&date=12-24').entries
    )
  ).toEqual(['2026-12-24', '2025-12-24']);
  expect(
    days(
      ask(
        `/api/workspace/daily/search?workspace=personal&q=${encodeURIComponent('#旅行')}`
      ).entries
    )
  ).toEqual(['2025-12-24']);
  expect(ask('/api/workspace/daily/tags?workspace=personal').tags).toEqual([
    { tag: '冬天', days: 1 },
    { tag: '旅行', days: 1 },
  ]);
  expect(
    days(
      ask('/api/workspace/daily/month?workspace=personal&month=2026-12').days
    )
  ).toEqual(['2026-12-20', '2026-12-24']);
});
