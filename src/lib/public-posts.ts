import { getCollection } from 'astro:content';
import path from 'node:path';
import { isPublicData, isPublicFile } from '../../scripts/content-policy.mjs';

export async function getPublicPosts() {
  const root = path.resolve('src/content');
  return (await getCollection('blog')).filter(
    (post) =>
      isPublicData(post.data) &&
      isPublicFile(
        path.resolve(post.filePath ?? `src/content/blog/${post.id}.mdx`),
        root
      )
  );
}
