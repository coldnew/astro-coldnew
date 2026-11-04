import { getCollection } from 'astro:content';
import path from 'node:path';
import { isPublicData, isPublicFile } from '../../scripts/content-policy.mjs';

export async function getPublicPosts() {
  const root = path.resolve('.generated/content');
  return (await getCollection('blog')).filter(
    (post) =>
      isPublicData(post.data) &&
      isPublicFile(
        path.resolve(post.filePath ?? `.generated/content/blog/${post.id}.mdx`),
        root
      )
  );
}
