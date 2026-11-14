import { noteTextChanges } from './source-changes';

const utf8 = new TextEncoder();

export type NotePatch = {
  version: 1;
  pageId: string;
  baseRevision: string;
  changes: { from: number; to: number; oldText: string; insert: string }[];
};

export function isNotePatch(value: unknown): value is NotePatch {
  if (!value || typeof value !== 'object') return false;
  const patch = value as Partial<NotePatch>;
  return (
    patch.version === 1 &&
    typeof patch.pageId === 'string' &&
    Boolean(patch.pageId) &&
    typeof patch.baseRevision === 'string' &&
    /^[a-f0-9]{64}$/.test(patch.baseRevision) &&
    Array.isArray(patch.changes) &&
    patch.changes.length <= 128 &&
    patch.changes.every(
      (change) =>
        change &&
        Number.isSafeInteger(change.from) &&
        Number.isSafeInteger(change.to) &&
        change.from >= 0 &&
        change.to >= change.from &&
        typeof change.oldText === 'string' &&
        typeof change.insert === 'string' &&
        change.oldText.length === change.to - change.from
    )
  );
}

/** UTF-16 offsets, exact original text and a revision: never fuzzy-match a write. */
export function applyNotePatch(source: string, patch: NotePatch): string {
  if (!isNotePatch(patch)) throw new Error('無效的局部修改。');
  let cursor = 0;
  let result = '';
  let previous: NotePatch['changes'][number] | undefined;
  for (const change of patch.changes) {
    if (
      change.from < cursor ||
      change.to > source.length ||
      (previous && previous.from === change.from) ||
      source.slice(change.from, change.to) !== change.oldText
    )
      throw new Error('局部修改基準不符，請重新讀取版本。');
    result += source.slice(cursor, change.from) + change.insert;
    cursor = change.to;
    previous = change;
  }
  return result + source.slice(cursor);
}

export function createNotePatch(
  pageId: string,
  baseRevision: string,
  before: string,
  after: string
): NotePatch | undefined {
  if (!/^[a-f0-9]{64}$/.test(baseRevision)) return undefined;
  const changes = preciseNoteChanges(before, after);
  const patch: NotePatch = { version: 1, pageId, baseRevision, changes };
  // Preserve the complete request for small/structural replacements and future formats.
  if (
    !isNotePatch(patch) ||
    utf8.encode(JSON.stringify(patch)).byteLength >=
      utf8.encode(JSON.stringify({ markdown: after })).byteLength
  )
    return undefined;
  return patch;
}

export function preciseNoteChanges(before: string, after: string) {
  return noteTextChanges(before, after).map((change) => {
    let from = change.from;
    let to = change.to;
    let insert = change.insert;
    // A changed line commonly contains just one new character.
    let prefix = 0;
    while (
      from + prefix < to &&
      prefix < insert.length &&
      before[from + prefix] === insert[prefix]
    )
      prefix++;
    from += prefix;
    insert = insert.slice(prefix);
    let suffix = 0;
    while (
      to - suffix > from &&
      suffix < insert.length &&
      before[to - suffix - 1] === insert[insert.length - suffix - 1]
    )
      suffix++;
    to -= suffix;
    insert = insert.slice(0, insert.length - suffix);
    return { from, to, oldText: before.slice(from, to), insert };
  });
}
