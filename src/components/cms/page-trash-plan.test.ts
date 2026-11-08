import { expect, test } from 'vitest';
import { planPageTrash } from './page-trash-plan';

const page = (id: string, parentId = '', workspaceId = 'personal') => ({
  id,
  parentId,
  workspaceId,
});
test('selecting a parent and child produces one write and counts all live descendants', () => {
  const root = page('root'),
    child = page('child', 'root'),
    grand = page('grand', 'child');
  const pages = [
    root,
    child,
    grand,
    { ...page('deleted', 'root'), deletedAt: 'yesterday' },
    page('other-workspace', 'root', 'blog'),
  ];
  const plan = planPageTrash(pages, [root, child]);
  expect(plan.roots.map((p) => p.id)).toEqual(['root']);
  expect(plan.affected.map((p) => p.id)).toEqual(['root', 'child', 'grand']);
});
test('independent selections keep all roots and an invalid cycle cannot silently delete nothing', () => {
  const first = page('first'),
    second = page('second', '', 'blog');
  expect(planPageTrash([first, second], [first, second]).roots).toEqual([
    first,
    second,
  ]);
  const a = page('a', 'b'),
    b = page('b', 'a');
  expect(() => planPageTrash([a, b], [a])).toThrow('階層有循環');
  expect(() => planPageTrash([a, b], [a, b])).toThrow('階層有循環');
});
