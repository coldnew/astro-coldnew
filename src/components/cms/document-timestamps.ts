import type { PostSummary } from './post-values';

/**
 * Keep editor timestamps in MDX, independent of publication metadata. A save
 * that changes neither the body nor any field is left unstamped: stamping it
 * would rewrite an unchanged note and move its revision, which makes another
 * tab's confirmation of an earlier save look like a lost result.
 */
export function withDocumentTimestamps(
  changes: Record<string, unknown>,
  post: PostSummary | undefined,
  savedAt: string,
  { bodyChanged = true }: { bodyChanged?: boolean } = {}
) {
  if (!bodyChanged && Object.keys(changes).length === 0) return changes;
  return {
    ...changes,
    ...(typeof post?.frontmatter?.createdAt === 'string'
      ? {}
      : { createdAt: post?.date ?? post?.createdAt ?? savedAt }),
    updatedAt: savedAt,
  };
}
