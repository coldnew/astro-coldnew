import fs from 'node:fs';
import path from 'node:path';
import { createContentStore } from '../content/content-store.mjs';
import {
  blogSlug,
  createPublicationStore,
  publishedAssetPath,
} from '../publish/publication-store.mjs';
import { staticFiles } from '../publish/stage-static-output.mjs';
import { pagesDir, publicationDir } from '../workspace/workspace-paths.mjs';

const publications = await createPublicationStore(publicationDir(), {
  notesRoot: pagesDir(),
}).active();
const publicIds = new Set(publications.map((entry) => entry.pageId));
const exactOutput = new Set(
  (await staticFiles(path.resolve('dist'))).map((file) => file.normalize('NFC'))
);
for (const publication of publications) {
  const route = `${decodeURIComponent(publication.url).replace(/^\//, '')}index.html`;
  if (!exactOutput.has(route))
    throw new Error(`Published route missing with exact case: ${route}`);
}
const posts = await createContentStore(pagesDir()).list();
const privatePosts = posts.filter(
  (post) =>
    post.workspaceId === 'blog' && !publicIds.has(post.id) && !post.deletedAt
);
const manifest = await createPublicationStore(publicationDir(), {
  notesRoot: pagesDir(),
}).manifest();
for (const post of privatePosts) {
  const exportPath =
    manifest.withdrawn?.[post.id]?.exportPath ??
    post.path.replace(/^blog\//, '');
  const output = path.join('dist/blog', blogSlug(exportPath), 'index.html');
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
