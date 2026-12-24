import { getCollection } from 'astro:content';
import path from 'node:path';
import {
  isPublicData,
  isPublicFile,
} from '../../scripts/content/content-policy.mjs';
import { generatedContentDir } from '../../scripts/workspace/workspace-paths.mjs';

export async function getPublicPosts() {
  const root = generatedContentDir();
  return (await getCollection('blog')).filter(
    (post) =>
      isPublicData(post.data) &&
      isPublicFile(
        path.resolve(post.filePath ?? `.generated/content/blog/${post.id}.mdx`),
        root
      )
  );
}
