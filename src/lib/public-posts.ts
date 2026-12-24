import { getCollection } from 'astro:content';
import path from 'node:path';
import {
  isPublicData,
  isPublicFile,
} from '../../scripts/content/content-policy.mjs';
import { generatedContentDir } from '../../scripts/workspace/workspace-paths.mjs';
import { tagSpellings, taxonomyTerms } from './blog-taxonomy.mjs';

export async function getPublicPosts() {
  const root = generatedContentDir();
  const posts = (await getCollection('blog')).filter(
    (post) =>
      isPublicData(post.data) &&
      isPublicFile(
        path.resolve(post.filePath ?? `.generated/content/blog/${post.id}.mdx`),
        root
      )
  );
  // One spelling per tag across the site, so case variants share one page.
  const spelling = tagSpellings(
    posts.map((post) => taxonomyTerms(post.data.tags))
  );
  return posts.map((post) => {
    const tags = taxonomyTerms(post.data.tags);
    const fixed = [
      ...new Set(tags.map((tag) => spelling.get(tag.toLowerCase()) ?? tag)),
    ];
    return fixed.join('\n') === tags.join('\n') || post.data.tags === undefined
      ? post
      : { ...post, data: { ...post.data, tags: fixed } };
  });
}
