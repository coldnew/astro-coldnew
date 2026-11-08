import { compareNoteConflict } from './note-conflicts';
import { isPendingNoteSave, type PendingNoteSave } from './pending-note-save';

export function recoveryMetadataMatches(
  expected: Record<string, unknown>,
  actual: Record<string, unknown>
) {
  const compared = compareNoteConflict(
    undefined,
    { revision: '', markdown: '', frontmatter: expected },
    { revision: '', markdown: '', frontmatter: actual }
  );
  return compared.fields.every(
    (field) =>
      !Object.hasOwn(expected, field.key) || field.change === 'unchanged'
  );
}

export type NoteRecoveryCopy = {
  version: 1;
  pending: PendingNoteSave;
  confirmed?: { id: string; path: string; revision: string; title: string };
};

export function isNoteRecoveryCopy(value: unknown): value is NoteRecoveryCopy {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const data = value as Record<string, unknown>;
  if (data.version !== 1 || !isPendingNoteSave(data.pending)) return false;
  const pending = data.pending;
  if (
    pending.page !== `new:${pending.requestId}` ||
    pending.documentId !== undefined ||
    pending.input.revision !== undefined ||
    pending.input.frontmatter.id !== undefined ||
    pending.input.frontmatter.published !== false ||
    pending.form.published !== false ||
    pending.form.workspaceId !== pending.input.frontmatter.workspaceId ||
    typeof pending.input.frontmatter.title !== 'string' ||
    pending.form.title !== pending.input.frontmatter.title
  )
    return false;
  if (data.confirmed === undefined) return true;
  if (!data.confirmed || typeof data.confirmed !== 'object') return false;
  const confirmed = data.confirmed as Record<string, unknown>;
  return (
    typeof confirmed.revision === 'string' &&
    /^[a-f0-9]{64}$/.test(confirmed.revision) &&
    ['id', 'path', 'revision', 'title'].every(
      (key) => typeof confirmed[key] === 'string' && Boolean(confirmed[key])
    )
  );
}

export const hasUnconfirmedRecoveryCopy = (value: unknown) =>
  value !== undefined &&
  (!isNoteRecoveryCopy(value) || value.confirmed === undefined);

/** A recovery is a new private root page, without another page's publishing/hierarchy identity. */
export function privateRecoveryFrontmatter(
  source: Record<string, unknown>,
  title: string,
  workspaceId: string
) {
  const next = structuredClone(source);
  for (const key of [
    'id',
    'published',
    'deletedAt',
    'deletedWith',
    'parentId',
    'order',
    'position',
    'alias',
    'template',
    'dailyTemplate',
  ])
    delete next[key];
  return { ...next, title, workspaceId, published: false };
}
