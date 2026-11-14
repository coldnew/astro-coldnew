import { edits, lines } from '../../lib/source-changes';
import {
  compareNoteConflict,
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
} from './note-conflicts';

export { noteTextChanges } from '../../lib/source-changes';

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
