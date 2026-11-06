import { expect, it } from 'vitest';
import { foldDiff, lineDiff } from './line-diff';

it('reports added, removed and unchanged lines', () => {
  expect(lineDiff('a\nb\nc\n', 'a\nB\nc\nd\n')).toEqual([
    { kind: 'same', text: 'a' },
    { kind: 'removed', text: 'b' },
    { kind: 'added', text: 'B' },
    { kind: 'same', text: 'c' },
    { kind: 'added', text: 'd' },
  ]);
  expect(lineDiff('same\n', 'same\n')).toEqual([
    { kind: 'same', text: 'same' },
  ]);
});

it('falls back to replace for very large inputs', () => {
  const big = Array.from({ length: 30 }, (_, i) => `line ${i}`).join('\n');
  const result = lineDiff(big, `${big}\nmore`, 10);
  expect(result.filter((line) => line.kind === 'removed')).toHaveLength(30);
  expect(result.filter((line) => line.kind === 'added')).toHaveLength(31);
});

it('folds long unchanged runs around changes', () => {
  const before = Array.from({ length: 20 }, (_, i) => `l${i}`).join('\n');
  const after = before.replace('l10', 'changed');
  const folded = foldDiff(lineDiff(before, after), 1);
  expect(folded[0]).toEqual({ kind: 'fold', count: 9 });
  expect(folded.filter((line) => line.kind !== 'fold')).toHaveLength(4);
  expect(folded.at(-1)).toEqual({ kind: 'fold', count: 8 });
});
