import {
  compareNoteConflict,
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
} from './note-conflicts';

type Edit = { start: number; end: number; text: string[] };
const lines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];

// Exact source lines, including line endings. Bound the LCS allocation on large pages.
function edits(base: string[], target: string[]): Edit[] | undefined {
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

export function mergeNoteText(
  base: string,
  local: string,
  remote: string
): string | undefined {
  if (local === remote || base === remote) return local;
  if (base === local) return remote;
  const source = lines(base);
  const a = edits(source, lines(local));
  const b = edits(source, lines(remote));
  if (!a || !b) return undefined;
  const combined = [...a];
  for (const next of b) {
    if (
      a.some(
        (edit) =>
          edit.start === next.start &&
          edit.end === next.end &&
          edit.text.join('') === next.text.join('')
      )
    )
      continue;
    // Touching replacements are safe; an insertion on either edge is ambiguous.
    if (
      a.some((edit) =>
        edit.start === edit.end || next.start === next.end
          ? next.start <= edit.end && edit.start <= next.end
          : next.start < edit.end && edit.start < next.end
      )
    )
      return undefined;
    combined.push(next);
  }
  const result: string[] = [];
  let offset = 0;
  for (const edit of combined.sort((a, b) => a.start - b.start)) {
    result.push(...source.slice(offset, edit.start), ...edit.text);
    offset = edit.end;
  }
  return [...result, ...source.slice(offset)].join('');
}

const protectedFields = new Set([
  'id',
  'workspaceId',
  'published',
  'deletedAt',
  'deletedWith',
  'alias',
]);

/** Rebase only provably disjoint raw source edits. Callers validate the merged MDX before applying. */
export function autoMergeNote(
  base: unknown,
  local: NoteConflictSnapshot,
  remote: NoteConflictSnapshot
): NoteConflictSnapshot | undefined {
  if (!isNoteConflictSnapshot(base) || base.revision !== local.revision)
    return undefined;
  const comparison = compareNoteConflict(base, local, remote);
  if (
    comparison.fields.some(
      (field) =>
        field.change === 'conflict' ||
        (protectedFields.has(field.key) && field.change !== 'unchanged')
    )
  )
    return undefined;
  const markdown = mergeNoteText(
    base.markdown,
    local.markdown,
    remote.markdown
  );
  if (markdown === undefined) return undefined;
  const frontmatter = Object.fromEntries(
    comparison.fields.flatMap((field) => {
      const value = field.change === 'local' ? field.local : field.remote;
      return value.present ? [[field.key, structuredClone(value.value)]] : [];
    })
  );
  return { revision: remote.revision, markdown, frontmatter };
}

/** Disjoint ranges let CodeMirror map local undo across remote edits. */
export function noteTextChanges(before: string, after: string) {
  const source = lines(before);
  const changes = edits(source, lines(after));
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
