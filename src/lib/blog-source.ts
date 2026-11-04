import { buildBlogNavigation } from './blog-navigation';
import { getPublicPosts } from './public-posts';

export async function getBlogNavigation(currentId?: string) {
  return buildBlogNavigation(await getPublicPosts(), currentId);
}
