import fs from 'node:fs';
import path from 'node:path';
import { isPublicFile } from './content-policy.mjs';
import { createContentStore } from './content-store.mjs';
import {
  createPublicationStore,
  publishedAssetPath,
} from './publication-store.mjs';
import { pagesDir, publicationDir } from './workspace-paths.mjs';

const publications = await createPublicationStore(publicationDir(), {
  notesRoot: pagesDir(),
}).active();
const publicIds = new Set(publications.map((entry) => entry.pageId));
const root = path.resolve('src/content/blog');
const posts = await createContentStore(root).list();
const privatePosts = posts.filter(
  (post) =>
    !publicIds.has(post.id) &&
    (!post.published ||
      post.deletedAt ||
      !isPublicFile(path.join(root, post.path), path.dirname(root)))
);
for (const post of privatePosts) {
  const output = path.join(
    'dist/blog',
    post.routeId.toLowerCase(),
    'index.html'
  );
  if (fs.existsSync(output)) throw new Error(`Private route leaked: ${output}`);
}
for (const publication of publications) {
  for (const asset of publication.data.assets) {
    const output = path.join('dist/blog', publishedAssetPath(asset));
    if (!fs.existsSync(output))
      throw new Error(`Published asset missing: ${output}`);
  }
}
for (const output of [
  'dist/cms/index.html',
  'dist/app/index.html',
  'dist/api/workspace/pages/index.html',
  'dist/api/cms/posts/index.html',
]) {
  if (fs.existsSync(output)) throw new Error(`Dev route leaked: ${output}`);
}
if (
  !fs.existsSync('dist/index.html') ||
  !fs.existsSync('dist/pagefind/pagefind.js')
)
  throw new Error('Run npm run build first');
console.log(
  `Verified ${privatePosts.length} private routes absent; no CMS or filesystem API in static output.`
);
