import { expect, test } from 'vitest';
import { trashedWith, trashRoots } from './trash-pages.mjs';

const page = (id: string, deletedWith?: string, workspaceId = 'personal') => ({
  id,
  workspaceId,
  deletedAt: '2026-11-08',
  frontmatter: { deletedWith },
});
test('groups valid batches but exposes missing, restored and cyclic owners', () => {
  const pages = [
    page('root'),
    page('child', 'root'),
    page('orphan', 'missing'),
    { ...page('live'), deletedAt: '' },
    page('after-restore', 'live'),
    page('cycle-a', 'cycle-b'),
    page('cycle-b', 'cycle-a'),
  ];
  expect(trashRoots(pages).map((p) => p.id)).toEqual([
    'root',
    'orphan',
    'after-restore',
    'cycle-a',
    'cycle-b',
  ]);
});
test('counts only trashed members in the same workspace and never the owner itself', () => {
  const root = page('root');
  const cross = page('cross', 'root', 'blog');
  const pages = [
    root,
    page('child', 'root'),
    cross,
    { ...page('live', 'root'), deletedAt: '' },
  ];
  expect(trashedWith(pages, root).map((p) => p.id)).toEqual(['child']);
  expect(trashRoots(pages).map((p) => p.id)).toEqual(['root', 'cross']);
  expect(trashedWith([page('self', 'self')], page('self'))).toEqual([]);
});
