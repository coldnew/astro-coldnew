import { Search } from 'lucide-react';
import { SITE_TITLE } from '../consts';
import { requestBlogSearch } from './BlogNavigation';

export function BlogHeader({ pathname }: { pathname: string }) {
  const items = [
    ['首頁', '/'],
    ['分類', '/categories/'],
    ['系列', '/series/'],
    ['主題', '/topics/'],
    ['歸檔', '/archives/'],
    ['標籤', '/tags/'],
  ];
  return (
    <>
      <header className="blog-mobile-header">
        <a href="/">{SITE_TITLE}</a>
        <button
          type="button"
          aria-label="Open search"
          onClick={requestBlogSearch}
        >
          <Search size={18} aria-hidden="true" />
        </button>
      </header>
      <nav className="blog-mobile-explore" aria-label="文章導覽">
        {items
          .filter(([, href]) =>
            ['/categories/', '/series/', '/archives/', '/tags/'].includes(href)
          )
          .map(([label, href]) => (
            <a
              key={href}
              href={href}
              aria-current={pathname.startsWith(href) ? 'page' : undefined}
            >
              {label}
            </a>
          ))}
      </nav>
      <header className="hidden bg-fd-background lg:block blog-classic-header">
        <div className="mx-auto max-w-[800px] px-5 pb-8 pt-10">
          <div className="flex items-start justify-between gap-8">
            <div className="m-0 shrink-0 text-[20px] font-bold leading-[1.7]">
              <span className="mx-auto block w-4/5 overflow-hidden">
                <span className="relative block h-px bg-fd-foreground" />
              </span>
              <a
                href="/"
                className="inline-block px-2 py-1 text-fd-foreground hover:text-fd-muted-foreground"
              >
                {SITE_TITLE}
              </a>
              <span className="mx-auto block w-4/5 overflow-hidden">
                <span className="relative block h-px bg-fd-foreground" />
              </span>
            </div>
            <nav
              aria-label="Main navigation"
              className="mt-2 flex flex-wrap justify-end gap-x-5 gap-y-2 text-[13px]"
            >
              {items.map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  aria-current={
                    pathname === href ||
                    (href !== '/' && pathname.startsWith(href))
                      ? 'page'
                      : undefined
                  }
                  className="border-b border-transparent py-1 hover:border-fd-foreground"
                >
                  {label}
                </a>
              ))}
              <button
                type="button"
                className="border-b border-transparent py-1 hover:border-fd-foreground"
                onClick={requestBlogSearch}
              >
                搜尋
              </button>
            </nav>
          </div>
        </div>
      </header>
    </>
  );
}
