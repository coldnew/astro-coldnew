import { isPublicData } from '../../scripts/content-policy.mjs';
import { SITE_TITLE } from '../consts';
import legacySeries from '../data/legacy-series.json';

export const BLOG_TOPICS = [
  {
    slug: 'emacs',
    title: 'Emacs',
    tags: ['emacs'],
    description: '編輯器設定、套件與日常工作流程。',
  },
  {
    slug: 'clojure',
    title: 'Clojure / ClojureScript',
    tags: ['clojure', 'clojurescript'],
    description: 'Clojure 與 ClojureScript 的程式開發筆記。',
  },
  {
    slug: 'ai-tools',
    title: 'AI 與開發工具',
    tags: ['opencode', 'agent', 'llm', 'gateway', 'claude'],
    description: 'Coding Agent、模型與開發工具的實作經驗。',
  },
  {
    slug: 'linux',
    title: 'Linux',
    tags: ['linux'],
    description: 'Linux 系統與工具的使用筆記。',
  },
];
export const BLOG_SERIES = [
  {
    slug: 'coding-agent-cpp',
    title: '使用 C++ 實現一個簡單的 Coding Agent',
    description: '從 API 呼叫、專案建置到對話程式。',
  },
  {
    slug: 'android-things',
    title: 'Android Things 學習筆記',
    description: '以 Raspberry Pi 3 學習 Android Things。',
  },
  {
    slug: 'emacs-packages',
    title: 'emacs 套件介紹',
    description: 'Emacs 套件的介紹與使用紀錄。',
  },
  ...legacySeries
    .filter(
      (group) => !['android-things', 'emacs-packages'].includes(group.slug)
    )
    .map(({ slug, title, description }) => ({ slug, title, description })),
];
export type BlogEntry = {
  id: string;
  data: {
    title?: string;
    description?: string;
    tags?: string[] | string;
    category?: string[] | string;
    date?: Date | string;
    published?: boolean;
    draft?: boolean;
    deletedAt?: string;
    series?: string;
    seriesOrder?: number;
    seriesLabel?: string;
  };
};
export type BlogArticle = {
  id: string;
  title: string;
  description: string;
  url: string;
  tags: string[];
  date: string;
  series?: string;
  seriesOrder: number;
  seriesLabel: string;
};
export type BlogSeries = {
  slug: string;
  title: string;
  description: string;
  url: string;
  articles: BlogArticle[];
};
export type BlogNavigationData = {
  author: { siteTitle: string; name: string; description: string };
  stats: { posts: number; tags: number; series: number };
  topics: {
    slug: string;
    title: string;
    url: string;
    count: number;
    description: string;
  }[];
  currentSeries?: BlogSeries;
};
function list(value: string[] | string | undefined) {
  return [
    ...new Set(
      (Array.isArray(value) ? value : (value?.split(/[,;]/) ?? []))
        .map((item) => item.trim())
        .filter(Boolean)
    ),
  ];
}
export function publicBlogArticles(entries: BlogEntry[]): BlogArticle[] {
  const unique = new Map<string, BlogArticle>();
  for (const entry of entries) {
    if (!isPublicData(entry.data)) continue;
    const date = entry.data.date ? new Date(entry.data.date) : undefined;
    unique.set(entry.id, {
      id: entry.id,
      title: entry.data.title || entry.id,
      description: entry.data.description || '',
      url: `/blog/${entry.id}/`,
      tags: list(entry.data.tags),
      date: date && Number.isFinite(date.getTime()) ? date.toISOString() : '',
      series: entry.data.series,
      seriesOrder: entry.data.seriesOrder ?? Number.MAX_SAFE_INTEGER,
      seriesLabel: entry.data.seriesLabel || entry.data.title || entry.id,
    });
  }
  return [...unique.values()];
}
function newest(a: BlogArticle, b: BlogArticle) {
  return b.date.localeCompare(a.date) || a.id.localeCompare(b.id);
}
export function getTopicArticles(entries: BlogEntry[], slug: string) {
  const topic = BLOG_TOPICS.find((item) => item.slug === slug);
  return topic
    ? publicBlogArticles(entries)
        .filter((post) => post.tags.some((tag) => topic.tags.includes(tag)))
        .sort(newest)
    : [];
}
export function getSeries(entries: BlogEntry[]): BlogSeries[] {
  const articles = publicBlogArticles(entries);
  return BLOG_SERIES.map((series) => ({
    ...series,
    url: `/series/${series.slug}/`,
    articles: articles
      .filter((post) => post.series === series.slug)
      .sort(
        (a, b) =>
          a.seriesOrder - b.seriesOrder ||
          a.date.localeCompare(b.date) ||
          a.id.localeCompare(b.id)
      ),
  })).filter((series) => series.articles.length > 0);
}
export function buildBlogNavigation(
  entries: BlogEntry[],
  currentId?: string
): BlogNavigationData {
  const articles = publicBlogArticles(entries);
  const series = getSeries(entries);
  return {
    author: {
      siteTitle: SITE_TITLE,
      name: 'Yen-Chin, Lee',
      description: '關於 Emacs、Clojure、Linux 與開發工具的筆記。',
    },
    stats: {
      posts: articles.length,
      tags: new Set(articles.flatMap((post) => post.tags)).size,
      series: series.length,
    },
    topics: BLOG_TOPICS.map((topic) => ({
      slug: topic.slug,
      title: topic.title,
      description: topic.description,
      url: `/topics/${topic.slug}/`,
      count: getTopicArticles(entries, topic.slug).length,
    })).filter((topic) => topic.count > 0),
    currentSeries: currentId
      ? series.find((group) =>
          group.articles.some((post) => post.id === currentId)
        )
      : undefined,
  };
}
export function getContinueReading(entries: BlogEntry[], currentId: string) {
  const articles = publicBlogArticles(entries);
  const current = articles.find((post) => post.id === currentId);
  if (!current)
    return {
      previous: undefined,
      next: undefined,
      related: [] as BlogArticle[],
    };
  const series = getSeries(entries).find(
    (group) => group.slug === current.series
  );
  const index =
    series?.articles.findIndex((post) => post.id === currentId) ?? -1;
  const related = articles
    .filter(
      (post) =>
        post.id !== current.id &&
        (!current.series || post.series !== current.series)
    )
    .map((post) => ({
      post,
      score: post.tags.filter((tag) => current.tags.includes(tag)).length,
    }))
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score || newest(a.post, b.post))
    .slice(0, 3)
    .map((item) => item.post);
  return {
    previous: index > 0 ? series?.articles[index - 1] : undefined,
    next: index >= 0 ? series?.articles[index + 1] : undefined,
    related,
  };
}
