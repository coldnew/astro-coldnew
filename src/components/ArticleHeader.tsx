import { articleDates } from '../lib/article-content';
import { blogCalendarDate } from '../lib/blog-date';
import { articleCategories, taxonomyPath } from '../lib/blog-taxonomy.mjs';

type Props = {
  title?: string;
  date?: Date | string;
  updatedDate?: Date | string;
  updated?: Date | string;
  category?: string | string[];
  series?: string;
  tags?: string[];
};

function DateText({ value }: { value: string }) {
  return <time dateTime={value}>{blogCalendarDate(value)}</time>;
}

/** Published article title block, shared by the blog page and the private preview. */
export function ArticleHeader(props: Props) {
  const { title = '', tags } = props;
  const dates = articleDates(props);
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
        {dates.published && (
          <span>
            發表於 <DateText value={dates.published} />
          </span>
        )}
        {dates.modified && (
          <span>
            (更新於 <DateText value={dates.modified} />)
          </span>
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
