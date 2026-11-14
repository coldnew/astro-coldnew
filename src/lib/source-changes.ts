export type Edit = { start: number; end: number; text: string[] };
export const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

// Exact source lines, including line endings. Bound the LCS allocation on large pages.
export function edits(base: string[], target: string[]): Edit[] | undefined {
  if (base.length * target.length > 1_000_000) return undefined;
  const table = Array.from(
    { length: base.length + 1 },
    () => new Uint32Array(target.length + 1)
  );
  for (let i = base.length - 1; i >= 0; i--)
    for (let j = target.length - 1; j >= 0; j--)
      table[i][j] =
        base[i] === target[j]
          ? table[i + 1][j + 1] + 1
          : Math.max(table[i + 1][j], table[i][j + 1]);
  const result: Edit[] = [];
  let i = 0;
  let j = 0;
  let edit: Edit | undefined;
  while (i < base.length || j < target.length) {
    if (i < base.length && j < target.length && base[i] === target[j]) {
      if (edit) result.push(edit);
      edit = undefined;
      i++;
      j++;
    } else {
      edit ??= { start: i, end: i, text: [] };
      if (
        i < base.length &&
        (j === target.length || table[i + 1][j] >= table[i][j + 1])
      )
        edit.end = ++i;
      else edit.text.push(target[j++]);
    }
  }
  if (edit) result.push(edit);
  return result;
}

/** Disjoint ranges let CodeMirror map local undo across remote edits. */
export function noteTextChanges(before: string, after: string) {
  const source = lines(before);
  const target = lines(after);
  let prefix = 0;
  while (
    prefix < source.length &&
    prefix < target.length &&
    source[prefix] === target[prefix]
  )
    prefix++;
  let suffix = 0;
  while (
    suffix < source.length - prefix &&
    suffix < target.length - prefix &&
    source[source.length - 1 - suffix] === target[target.length - 1 - suffix]
  )
    suffix++;
  const middle = edits(
    source.slice(prefix, source.length - suffix),
    target.slice(prefix, target.length - suffix)
  );
  const changes = middle?.map((edit) => ({
    ...edit,
    start: edit.start + prefix,
    end: edit.end + prefix,
  }));
  if (!changes) return [{ from: 0, to: before.length, insert: after }];
  const offsets = [0];
  for (const line of source)
    offsets.push(offsets[offsets.length - 1] + line.length);
  return changes.map((edit) => ({
    from: offsets[edit.start],
    to: offsets[edit.end],
    insert: edit.text.join(''),
  }));
}
