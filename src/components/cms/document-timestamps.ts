import type { PostSummary } from './post-values';

/** Keep editor timestamps in MDX, independent of publication metadata. */
export function withDocumentTimestamps(
  changes: Record<string, unknown>,
  post: PostSummary | undefined,
  savedAt: string
) {
  return {
    ...changes,
    ...(typeof post?.frontmatter?.createdAt === 'string'
      ? {}
      : { createdAt: post?.date ?? post?.createdAt ?? savedAt }),
    updatedAt: savedAt,
  };
}
