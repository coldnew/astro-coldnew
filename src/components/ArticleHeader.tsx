import { blogCalendarDate } from '../lib/blog-date';
import { articleCategories, taxonomyPath } from '../lib/blog-taxonomy.mjs';
import { getMarkdownStats } from '../lib/markdown-stats';

type Props = {
  title?: string;
  date?: Date | string;
  updatedDate?: Date | string;
  updated?: Date | string;
  category?: string | string[];
  series?: string;
  tags?: string[];
  /** Editor timestamps kept in workspace frontmatter (preview only). */
  createdAt?: string;
  updatedAt?: string;
  /** MDX source, for the same reading time and counts the editor shows. */
  body?: string;
};

const validDate = (value?: Date | string) =>
  value !== undefined && Number.isFinite(new Date(value).getTime())
    ? value
    : undefined;

/** Same dates as the editor status bar: created, then the latest update. */
export function articleTimeline(props: Props) {
  const created = validDate(props.createdAt) ?? validDate(props.date);
  const updated =
    validDate(props.updatedAt) ??
    validDate(props.updatedDate) ??
    validDate(props.updated) ??
    created;
  return { created, updated };
}

function DateText({ value }: { value: Date | string }) {
  const iso = new Date(value).toISOString();
  return (
    <time dateTime={iso}>{blogCalendarDate(value).replaceAll('-', '/')}</time>
  );
}

/** Published article title block, shared by the blog page and the private preview. */
export function ArticleHeader(props: Props) {
  const { title = '', tags } = props;
  const { created, updated } = articleTimeline(props);
  const stats = props.body ? getMarkdownStats(props.body) : undefined;
  const categories = articleCategories(props);
  return (
    <>
      <h1
        data-pagefind-meta="title"
        className="mb-3 text-[1.75rem] font-semibold leading-tight"
      >
        {title}
      </h1>
      <div className="mb-6 flex flex-wrap gap-x-3 gap-y-1 text-sm text-fd-muted-foreground">
        {created && (
          <span>
            建立 <DateText value={created} />
          </span>
        )}
        {updated && (
          <span>
            最後更新 <DateText value={updated} />
          </span>
        )}
        {stats && (
          <>
            <span>約 {stats.minutes} 分鐘</span>
            <span>{stats.words} 字</span>
            <span>{stats.chars} 字元</span>
          </>
        )}
        {categories.length > 0 && (
          <span>
            分類：
            {categories.map((name, index) => (
              <span key={name}>
                {index > 0 && '、'}
                <a
                  href={taxonomyPath('categories', name)}
                  className="text-fd-primary hover:underline"
                >
                  {name}
                </a>
              </span>
            ))}
          </span>
        )}
      </div>
      {tags && tags.length > 0 && (
        <div className="mb-8 flex flex-wrap gap-2">
          {tags.map((tag) => (
            <a
              key={tag}
              href={taxonomyPath('tags', tag)}
              className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium bg-fd-secondary text-fd-secondary-foreground hover:bg-fd-accent transition-colors"
            >
              #{tag}
            </a>
          ))}
        </div>
      )}
    </>
  );
}
