import rss from '@astrojs/rss';
import { articleSummary } from '../lib/article-content';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { getPublicPosts } from '../lib/public-posts';

export async function GET(context: any) {
  const posts = (await getPublicPosts())
    .filter((post) => post.data.published !== false)
    .sort((a, b) => {
      const aTime = a.data.date ? new Date(a.data.date).getTime() : 0;
      const bTime = b.data.date ? new Date(b.data.date).getTime() : 0;
      return bTime - aTime;
    });

  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site || 'https://coldnew.github.io',
    items: posts.map((post) => ({
      title: post.data.title ?? 'Untitled',
      description: articleSummary(post.data, post.body),
      pubDate: post.data.date,
      link: `/blog/${post.id}/`,
    })),
  });
}
