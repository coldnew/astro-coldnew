export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

/**
 * Line diff from `before` to `after` (longest common subsequence). Large
 * inputs fall back to a plain replace so the browser never stalls.
 */
export function lineDiff(
  before: string,
  after: string,
  limit = 4000
): DiffLine[] {
  const a = before.replace(/\n$/, '').split('\n');
  const b = after.replace(/\n$/, '').split('\n');
  if (a.length * b.length > limit * limit)
    return [
      ...a.map((text) => ({ kind: 'removed' as const, text })),
      ...b.map((text) => ({ kind: 'added' as const, text })),
    ];
  const table = Array.from(
    { length: a.length + 1 },
    () => new Uint32Array(b.length + 1)
  );
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      table[i][j] =
        a[i] === b[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      result.push({ kind: 'same', text: a[i] });
      i++;
      j++;
    } else if (table[i + 1][j] >= table[i][j + 1])
      result.push({ kind: 'removed', text: a[i++] });
    else result.push({ kind: 'added', text: b[j++] });
  }
  while (i < a.length) result.push({ kind: 'removed', text: a[i++] });
  while (j < b.length) result.push({ kind: 'added', text: b[j++] });
  return result;
}

/** Changed lines with a little surrounding context; long unchanged runs fold. */
export function foldDiff(lines: DiffLine[], context = 2) {
  const keep = lines.map((line) => line.kind !== 'same');
  const shown = lines.map((_, index) =>
    keep.slice(Math.max(0, index - context), index + context + 1).some(Boolean)
  );
  const out: (DiffLine | { kind: 'fold'; count: number })[] = [];
  lines.forEach((line, index) => {
    if (shown[index]) out.push(line);
    else {
      const last = out[out.length - 1];
      if (last?.kind === 'fold') last.count++;
      else out.push({ kind: 'fold', count: 1 });
    }
  });
  return out;
}
