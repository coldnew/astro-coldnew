import { expect, test } from 'vitest';
import { deltaFallbackReason, postFromDelta } from './remote-delta';

const r = (c: string) => c.repeat(64);
const base = { revision: r('a'), markdown: 'one\n', frontmatter: {} };

test('a pushed patch on our revision rebuilds the page; anything else reads it', () => {
  const patch = {
    version: 1 as const,
    pageId: 'p1',
    baseRevision: r('a'),
    changes: [{ from: 4, to: 4, oldText: '', insert: 'two\n' }],
  };
  const change = {
    type: 'page' as const,
    path: 'a.mdx',
    revision: r('b'),
    delta: {
      version: 1 as const,
      patch,
      post: {
        id: 'p1',
        workspaceId: 'w',
        path: 'a.mdx',
        revision: r('b'),
        previewUrl: '/x',
        frontmatter: {},
      } as never,
    },
  };
  expect(postFromDelta(change, base, 'p1', 'w')?.markdown).toBe('one\ntwo\n');
  expect(postFromDelta(change, base, 'p1', 'other')).toBeUndefined();
  expect(
    postFromDelta(change, { ...base, revision: r('c') }, 'p1', 'w')
  ).toBeUndefined();
  expect(deltaFallbackReason(change, r('c'))).toBe('stale-base');
  expect(deltaFallbackReason({ ...change, delta: undefined }, r('a'))).toBe(
    'missing-delta'
  );
  expect(deltaFallbackReason({ ...change, revision: null }, r('a'))).toBe(
    'reconcile'
  );
});
