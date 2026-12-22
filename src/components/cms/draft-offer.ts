import { lineDiff } from './line-diff';
import { autoMergeNote } from './note-auto-merge';
import {
  compareNoteConflict,
  isNoteConflictSnapshot,
  type NoteConflictSnapshot,
} from './note-conflicts';

export type ChangeSummary = {
  added: number;
  removed: number;
  /** Frontmatter keys whose value differs. */
  fields: string[];
};

/** What a stored draft would change, and what the server changed since it began. */
export type DraftComparison = {
  /** Where the draft started; undefined for old drafts that kept no base. */
  base?: NoteConflictSnapshot;
  local: NoteConflictSnapshot;
  remote: NoteConflictSnapshot;
  /** Draft vs. its base, or vs. the server when there is no base. */
  yours: ChangeSummary;
  /** Server vs. the draft's base; undefined when the server did not move. */
  theirs?: ChangeSummary;
  /** The draft holds nothing beyond where it started. */
  noEdits: boolean;
  /** Both sides' edits combined, when they touch different lines and fields. */
  merged?: NoteConflictSnapshot;
};

function summarize(
  from: NoteConflictSnapshot,
  to: NoteConflictSnapshot
): ChangeSummary {
  let added = 0;
  let removed = 0;
  for (const line of lineDiff(from.markdown, to.markdown))
    if (line.kind === 'added') added++;
    else if (line.kind === 'removed') removed++;
  const fields = compareNoteConflict(from, to, to)
    .fields.filter((field) => field.change !== 'unchanged')
    .map((field) => field.key);
  return { added, removed, fields };
}

const empty = (summary: ChangeSummary) =>
  !summary.added && !summary.removed && !summary.fields.length;

export function compareDraft(
  base: unknown,
  local: NoteConflictSnapshot,
  remote: NoteConflictSnapshot
): DraftComparison {
  const start = isNoteConflictSnapshot(base) ? base : undefined;
  const yours = summarize(start ?? remote, local);
  const moved = start !== undefined && start.revision !== remote.revision;
  const theirs = moved ? summarize(start, remote) : undefined;
  return {
    base: start,
    local,
    remote,
    yours,
    theirs,
    noEdits: start !== undefined && empty(yours),
    merged: moved ? autoMergeNote(start, local, remote) : undefined,
  };
}

/** One line for the banner, e.g. 「正文 +3／−1 行、標題」. */
export function describeChanges(summary: ChangeSummary) {
  const parts: string[] = [];
  if (summary.added || summary.removed)
    parts.push(`正文 +${summary.added}／−${summary.removed} 行`);
  if (summary.fields.length) parts.push(`欄位 ${summary.fields.join('、')}`);
  return parts.join('、') || '沒有內容差異';
}
