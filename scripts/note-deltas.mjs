// @ts-check
import { createNotePatch } from '../src/lib/note-patch.ts';

/**
 * @typedef {{ id: string, workspaceId: string, path: string, revision: string, markdown: string, frontmatter: Record<string, unknown>, previewUrl: string }} DeltaPage
 * @typedef {{ type: string, path: string, revision?: string, [key: string]: unknown }} WorkspaceChange
 */

/**
 * Bounded, disposable transitions. Only the stream viewing this page receives content.
 *
 * @param {{ limit?: number, maxBytes?: number }} [options]
 */
export function createNoteDeltas({ limit = 64, maxBytes = 32768 } = {}) {
  const entries = new Map();
  return {
    /**
     * @param {DeltaPage | null | undefined} before
     * @param {DeltaPage} after
     */
    remember(before, after) {
      if (!before || before.id !== after.id) return;
      const patch = createNotePatch(
        after.id,
        before.revision,
        before.markdown,
        after.markdown
      );
      if (!patch) return;
      const delta = {
        version: 1,
        patch,
        post: {
          id: after.id,
          workspaceId: after.workspaceId,
          path: after.path,
          revision: after.revision,
          frontmatter: after.frontmatter,
          previewUrl: after.previewUrl,
        },
      };
      if (Buffer.byteLength(JSON.stringify(delta)) > maxBytes) return;
      entries.delete(after.path);
      entries.set(after.path, delta);
      while (entries.size > limit) entries.delete(entries.keys().next().value);
    },
    /**
     * @param {WorkspaceChange[]} changes
     * @param {string | null} pageId
     */
    forStream(changes, pageId) {
      return changes.map((change) => {
        const delta = entries.get(change.path);
        return change.type === 'page' &&
          delta?.post.id === pageId &&
          delta.post.revision === change.revision
          ? { ...change, id: pageId, delta }
          : change;
      });
    },
    clear() {
      entries.clear();
    },
  };
}
