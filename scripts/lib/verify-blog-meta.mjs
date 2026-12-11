import { writeFile } from 'node:fs/promises';
import path from 'node:path';

/**
 * The Blog route builds only when the workspace's pages/meta.json publishes
 * the blog (src/lib/source.ts). Isolated verification workspaces need it like
 * a real workspace and the committed fixtures have it.
 */
export function writePublishedBlogMeta(pagesDirectory) {
  return writeFile(
    path.join(pagesDirectory, 'meta.json'),
    `${JSON.stringify({ title: 'Blog', root: true, published: true, pages: ['...'] }, null, 2)}\n`
  );
}
