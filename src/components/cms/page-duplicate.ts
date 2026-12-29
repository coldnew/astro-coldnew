import { uniqueId } from './browser-utils';
import type { PostDetail } from './frontmatter-form';
import { fetchJson } from './request-utils';

/** The frontmatter of a copy: a new private note, titled 「… 的副本」. */
export function copyFrontmatter(frontmatter: Record<string, unknown>) {
  // A copy gets a new id and no trash or publication state.
  const {
    id: _id,
    deletedAt: _deleted,
    published: _published,
    ...rest
  } = frontmatter;
  return { ...rest, title: `${String(rest.title || '未命名筆記')} 的副本` };
}

/**
 * Saves a copy of the page at `path` and returns where it went. With
 * folders per workspace the server picks the path; otherwise a new file.
 */
export async function duplicatePage(
  path: string,
  workspaceDirectories: boolean
) {
  const { post } = await fetchJson<{ post: PostDetail }>(
    `/api/workspace/page?path=${encodeURIComponent(path)}`
  );
  const frontmatter = copyFrontmatter(post.frontmatter);
  const copy = await fetchJson<{ post: PostDetail }>('/api/workspace/page', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      path: workspaceDirectories ? undefined : `note-${uniqueId()}.mdx`,
      frontmatter,
      markdown: post.markdown,
    }),
  });
  return { path: copy.post.path, title: frontmatter.title };
}
