// @ts-check
import { ContentError } from '../content/content-store.mjs';

/** @import { ContentStore } from '../content/note-types' */

/**
 * Source-bound proposal: no frontmatter, no writes, and no stale results.
 *
 * @param {Pick<ContentStore, 'read'>} store
 * @param {(payload: { instruction: string, context: string }, signal?: AbortSignal) => Promise<{ text: string }>} generate
 * @param {Record<string, unknown>} payload `path` and the `revision` the user saw
 * @param {AbortSignal} [signal]
 */
export async function generatePageSummary(store, generate, payload, signal) {
  const page = await store.read(payload.path);
  if (
    page.frontmatter?.deletedAt ||
    !payload.revision ||
    page.revision !== payload.revision
  )
    throw new ContentError('文章已變更，請儲存後重新產生摘要', 409);
  const result = await generate(
    {
      instruction:
        '請以繁體中文將這篇文章整理成一段約 100–180 字的摘要。只輸出摘要純文字，不加標題、Markdown 或前言，不補充正文未提到的資訊。',
      context: page.markdown,
    },
    signal
  );
  signal?.throwIfAborted();
  const current = await store.read(payload.path);
  if (current.frontmatter?.deletedAt || current.revision !== page.revision)
    throw new ContentError('文章已變更，請重新產生摘要', 409);
  return { text: result.text, revision: page.revision };
}
