import rss from '@astrojs/rss';
import { NO_CLAUDE_NOTICE, SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { AI_SUMMARY, articleSummaryDetails } from '../lib/article-content';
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
    items: posts.map((post) => {
      const summary = articleSummaryDetails(post.data, post.body);
      return {
        title: post.data.title ?? 'Untitled',
        description:
          summary.source === AI_SUMMARY
            ? `${AI_SUMMARY}：${summary.text}`
            : summary.text,
        pubDate: post.data.date,
        link: `/blog/${post.id}/`,
      };
    }),
    customData: `<copyright>${NO_CLAUDE_NOTICE}</copyright>`,
  });
}
