/** Raw source snapshots: unknown MDX and frontmatter are compared without rewriting. */
export type NoteConflictSnapshot = {
  revision: string;
  markdown: string;
  frontmatter: Record<string, unknown>;
};

export type ConflictChange =
  | 'unchanged'
  | 'local'
  | 'remote'
  | 'same-change'
  | 'conflict'
  | 'unknown-base';

export type ConflictValue =
  | { present: false }
  | { present: true; value: unknown };

const canonical = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object')
    return `{${Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`)
      .join(',')}}`;
  return JSON.stringify(value) ?? 'undefined';
};

const change = (
  base: ConflictValue | undefined,
  local: ConflictValue,
  remote: ConflictValue
): ConflictChange => {
  const same = canonical(local) === canonical(remote);
  if (!base) return same ? 'unchanged' : 'unknown-base';
  const localChanged = canonical(base) !== canonical(local);
  const remoteChanged = canonical(base) !== canonical(remote);
  if (!localChanged && !remoteChanged) return 'unchanged';
  if (same) return 'same-change';
  if (!localChanged) return 'remote';
  if (!remoteChanged) return 'local';
  return 'conflict';
};

const field = (values: Record<string, unknown>, key: string): ConflictValue =>
  Object.hasOwn(values, key)
    ? { present: true, value: values[key] }
    : { present: false };

/** Apply only explicit editor changes; absent/unsupported fields stay in the source. */
export function projectConflictFrontmatter(
  source: Record<string, unknown>,
  changes: Record<string, unknown>,
  preserveEmptyFields: string[] = []
) {
  const next = structuredClone({ ...source, ...changes });
  for (const [key, value] of Object.entries(changes))
    if ((value === '' || value == null) && !preserveEmptyFields.includes(key))
      delete next[key];
  return next;
}

export function isNoteConflictSnapshot(
  value: unknown
): value is NoteConflictSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const candidate = value as Record<string, unknown>;
  return (
    typeof candidate.revision === 'string' &&
    Boolean(candidate.revision) &&
    typeof candidate.markdown === 'string' &&
    Boolean(candidate.frontmatter) &&
    typeof candidate.frontmatter === 'object' &&
    !Array.isArray(candidate.frontmatter)
  );
}

/** Classification is read-only. Even disjoint changes need an explicit resolution. */
export function compareNoteConflict(
  base: NoteConflictSnapshot | undefined,
  local: NoteConflictSnapshot,
  remote: NoteConflictSnapshot
) {
  const keys = [
    ...new Set([
      ...Object.keys(base?.frontmatter ?? {}),
      ...Object.keys(local.frontmatter),
      ...Object.keys(remote.frontmatter),
    ]),
  ].sort();
  return {
    hasBase: base !== undefined,
    markdown: change(
      base && { present: true, value: base.markdown },
      { present: true, value: local.markdown },
      { present: true, value: remote.markdown }
    ),
    fields: keys.map((key) => ({
      key,
      base: base && field(base.frontmatter, key),
      local: field(local.frontmatter, key),
      remote: field(remote.frontmatter, key),
      change: change(
        base && field(base.frontmatter, key),
        field(local.frontmatter, key),
        field(remote.frontmatter, key)
      ),
    })),
  };
}
