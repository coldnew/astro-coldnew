import { applyNotePatch, isNotePatch } from '../../lib/note-patch';
import type { PostDetail } from './frontmatter-form';
import { isNoteConflictSnapshot } from './note-conflicts';
import type { WorkspaceChange } from './save-actions';

/**
 * The open page rebuilt from a pushed change, without reading the file:
 * only when the change is a well-formed patch on exactly the revision we
 * hold, for this page in this workspace. Otherwise undefined, and the
 * caller reads the authoritative page.
 */
export function postFromDelta(
  change: WorkspaceChange,
  base: unknown,
  pageId: string,
  workspaceId: string
): PostDetail | undefined {
  const delta = change.delta;
  if (
    delta?.version !== 1 ||
    !isNotePatch(delta.patch) ||
    !isNoteConflictSnapshot(base) ||
    delta.patch.baseRevision !== base.revision ||
    delta.patch.pageId !== pageId ||
    delta.post.id !== pageId ||
    delta.post.workspaceId !== workspaceId ||
    delta.post.revision !== change.revision ||
    !/^[a-f0-9]{64}$/.test(delta.post.revision) ||
    typeof delta.post.path !== 'string' ||
    !/\.mdx?$/.test(delta.post.path) ||
    typeof delta.post.previewUrl !== 'string' ||
    !delta.post.frontmatter ||
    typeof delta.post.frontmatter !== 'object' ||
    Array.isArray(delta.post.frontmatter)
  )
    return undefined;
  try {
    return {
      ...delta.post,
      markdown: applyNotePatch(base.markdown, delta.patch),
    };
  } catch {
    return undefined; // A patch that no longer applies: read the page instead.
  }
}

/** Why a change could not be applied directly, for the sync trace. */
export function deltaFallbackReason(
  change: WorkspaceChange,
  revision: string | undefined
) {
  if (!change.revision) return 'reconcile';
  if (!change.delta) return 'missing-delta';
  return change.delta.patch?.baseRevision !== revision
    ? 'stale-base'
    : 'invalid-delta';
}
