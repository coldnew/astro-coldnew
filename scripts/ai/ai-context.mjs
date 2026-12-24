// @ts-check
/** @import { ContentStore } from '../content/note-types' */
import { referenceContext } from '../../src/lib/ai-reference-context.mjs';
import { ContentError } from '../content/content-errors.mjs';

/**
 * Resolve only explicit references, with the same snapshots the user previewed.
 *
 * @param {Pick<ContentStore, 'read'>} store
 * @param {Record<string, unknown>} payload
 */
export async function resolveAiContext(store, payload) {
  const references = payload.sources ?? [];
  if (!Array.isArray(references) || references.length > 5)
    throw new ContentError('最多引用 5 篇筆記');
  if (typeof payload.context !== 'string' || payload.context.length > 80000)
    throw new ContentError('筆記內容格式或長度不正確');
  const ids = new Set();
  const sources = [];
  for (const reference of references) {
    if (
      !reference ||
      typeof reference.path !== 'string' ||
      typeof reference.id !== 'string' ||
      typeof reference.revision !== 'string' ||
      !reference.id ||
      !reference.revision
    )
      throw new ContentError('引用筆記格式無效');
    if (ids.has(reference.id)) throw new ContentError('引用筆記不可重複');
    ids.add(reference.id);
    const page = await store.read(reference.path);
    if (
      page.id !== reference.id ||
      page.revision !== reference.revision ||
      page.frontmatter.deletedAt
    )
      throw new ContentError(
        '引用筆記已變更或移至垃圾桶，請重新開始並重新加入來源',
        409
      );
    sources.push({
      id: page.id,
      title: String(page.frontmatter.title || page.path),
      markdown: page.markdown,
    });
  }
  const context = referenceContext(payload.context, sources);
  if (context.length > 80000)
    throw new ContentError('引用與正文合計超過 80,000 字，請移除部分來源');
  return { ...payload, context };
}
