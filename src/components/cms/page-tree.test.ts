import { expect, test } from 'vitest';
import { flattenPageTree } from './page-tree';

test('orders siblings and keeps orphaned and cyclic pages visible', () => {
  const pages = [
    { id: 'child', title: 'Child', path: 'c.mdx', parentId: 'root' },
    { id: 'root', title: 'Root', path: 'r.mdx', order: 0 },
    {
      id: 'orphan',
      title: 'Orphan',
      path: 'o.mdx',
      parentId: 'missing',
      order: 1,
    },
    { id: 'cycle', title: 'Cycle', path: 'x.mdx', parentId: 'cycle' },
  ];
  const tree = flattenPageTree(pages);
  expect(tree.map(({ page }) => page.id)).toEqual([
    'root',
    'child',
    'orphan',
    'cycle',
  ]);
  expect(tree[1].depth).toBe(1);
});

test('collapsed descendants stay hidden while orphan/cycle recovery remains visible', () => {
  const pages = [
    { id: 'root', path: 'r.mdx', title: 'Root' },
    { id: 'child', path: 'c.mdx', title: 'Child', parentId: 'root' },
    { id: 'grandchild', path: 'g.mdx', title: 'Grandchild', parentId: 'child' },
  ];
  expect(
    flattenPageTree(pages, new Set(['root'])).map(({ page }) => page.id)
  ).toEqual(['root']);
  expect(
    flattenPageTree(pages, new Set(['child'])).map(({ page }) => page.id)
  ).toEqual(['root', 'child']);
  expect(flattenPageTree(pages)[0].hasChildren).toBe(true);
  expect(flattenPageTree(pages)[2].hasChildren).toBe(false);
});
