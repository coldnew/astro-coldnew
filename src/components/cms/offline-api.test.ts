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
