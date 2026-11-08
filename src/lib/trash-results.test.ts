import { expect, test } from 'vitest';
import { mergeEmptyTrashResults, type PurgeResult } from './trash-results';

const result = (id: string, ok: boolean): PurgeResult => ({
  id,
  title: id,
  path: `${id}.mdx`,
  revision: 'v1',
  ok,
  state: ok ? 'deleted' : 'failed',
  message: id,
  purgedIds: ok ? [id] : [],
  retryTargets: ok ? [] : [{ id, path: `${id}.mdx`, revision: 'v1' }],
});
test('retrying one failure retains successes and other outstanding items', () => {
  const previous = {
    ok: false,
    purged: 1,
    results: [
      result('done', true),
      result('retry', false),
      result('later', false),
    ],
  };
  const merged = mergeEmptyTrashResults(previous, {
    ok: true,
    purged: 1,
    results: [result('retry', true)],
  });
  expect(merged.purged).toBe(2);
  expect(merged.results.map((item) => item.ok)).toEqual([true, true, false]);
  expect(merged.results[2].retryTargets[0].id).toBe('later');
});
test('remaining children complete their original partially removed group without duplicate counts', () => {
  const partial = {
    ...result('parent', false),
    state: 'partial' as const,
    purgedIds: ['parent'],
    retryTargets: [{ id: 'child', path: 'child.mdx', revision: 'v1' }],
  };
  const merged = mergeEmptyTrashResults(
    { ok: false, purged: 1, results: [partial] },
    { ok: true, purged: 1, results: [result('child', true)] }
  );
  expect(merged.ok).toBe(true);
  expect(merged.purged).toBe(2);
  expect(merged.results).toHaveLength(1);
  expect(merged.results[0].id).toBe('parent');
  expect(merged.results[0].retryTargets).toEqual([]);
});
test('a second partial failure replaces retry targets with the remaining files', () => {
  const first = {
    ...result('parent', false),
    purgedIds: ['parent'],
    retryTargets: [{ id: 'child', path: 'child.mdx', revision: 'v1' }],
  };
  const next = {
    ...result('child', false),
    purgedIds: ['child'],
    retryTargets: [{ id: 'grand', path: 'grand.mdx', revision: 'v2' }],
  };
  const merged = mergeEmptyTrashResults(
    { ok: false, purged: 1, results: [first] },
    { ok: false, purged: 1, results: [next] }
  );
  expect(merged.purged).toBe(2);
  expect(merged.results[0].retryTargets[0].id).toBe('grand');
});
