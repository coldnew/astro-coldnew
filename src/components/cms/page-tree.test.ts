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
