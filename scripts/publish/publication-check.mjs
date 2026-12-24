import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isPublicFile } from '../content/content-policy.mjs';
import { createContentStore } from '../content/content-store.mjs';
import { generatedContentDir } from '../workspace/workspace-paths.mjs';

export async function checkPublication(
  root = path.join(generatedContentDir(), 'blog')
) {
  const posts = await createContentStore(root).list();
  const issues = [];
  const byId = new Map();
  const routes = new Set();
  for (const post of posts) {
    if (byId.has(post.id)) issues.push(`Duplicate page ID: ${post.id}`);
    byId.set(post.id, post);
    if (
      post.deletedAt ||
      !post.published ||
      !isPublicFile(path.join(root, post.path), path.dirname(root))
    )
      continue;
    const route = post.routeId.toLowerCase();
    if (routes.has(route)) issues.push(`Duplicate route: ${route}`);
    routes.add(route);
  }
  const publicPosts = posts.filter(
    (post) =>
      !post.deletedAt &&
      post.published &&
      isPublicFile(path.join(root, post.path), path.dirname(root))
  );
  const publicIds = new Set(publicPosts.map((post) => post.id));
  for (const post of publicPosts) {
    for (const match of post.markdown.matchAll(/\]\(page:([^\s)]+)\)/g)) {
      if (!publicIds.has(match[1]))
        issues.push(
          `${post.path}: link to missing or private page ${match[1]}`
        );
    }
    if (!post.title?.trim()) issues.push(`${post.path}: missing title`);
  }
  return {
    publicCount: publicPosts.length,
    privateCount: posts.length - publicPosts.length,
    issues,
  };
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const result = await checkPublication();
  console.log(JSON.stringify(result, null, 2));
  if (result.issues.length) process.exitCode = 1;
}
