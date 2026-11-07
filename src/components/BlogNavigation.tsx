import { Menu, Search, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { BlogNavigationData } from '../lib/blog-navigation';
import { PagefindSearchDialog } from './PagefindSearch';

export function requestBlogSearch() {
  window.dispatchEvent(new Event('blog:search'));
}
export function BlogNavigation({
  navigation,
  pathname,
}: {
  navigation: BlogNavigationData;
  pathname: string;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const searchReturn = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    function search() {
      const focused = document.activeElement;
      searchReturn.current = dialog.current?.contains(focused)
        ? toggle.current
        : focused instanceof HTMLElement
          ? focused
          : toggle.current;
      dialog.current?.close();
      setOpen(false);
      setSearchOpen(true);
    }
    function key(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        search();
      }
    }
    window.addEventListener('blog:search', search);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('blog:search', search);
      window.removeEventListener('keydown', key);
    };
  }, []);
  useEffect(() => {
    if (!open && !searchOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open, searchOpen]);
  function active(href: string) {
    let path = pathname;
    try {
      path = decodeURIComponent(pathname);
    } catch {
      /* Keep malformed paths readable. */
    }
    return href === '/'
      ? path === '/'
      : path.replace(/\/$/, '') === href.replace(/\/$/, '') ||
          path.startsWith(href.endsWith('/') ? href : `${href}/`);
  }
  return (
    <>
      <button
        ref={toggle}
        type="button"
        className="blog-menu-toggle"
        aria-label="Open sidebar"
        aria-controls="blog-navigation"
        aria-expanded={open}
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <Menu size={18} aria-hidden="true" />
      </button>
      <dialog
        ref={dialog}
        id="blog-navigation"
        className="blog-drawer"
        aria-label="網站導覽"
        data-pagefind-ignore
        onClose={() => setOpen(false)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.currentTarget.close();
            return;
          }
          if (event.key !== 'Tab') return;
          const focusable = [
            ...event.currentTarget.querySelectorAll<HTMLElement>(
              'a[href],button:not([disabled]),[tabindex="0"]'
            ),
          ].filter((element) => element.getClientRects().length > 0);
          const first = focusable[0],
            last = focusable.at(-1);
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onClick={(event) => {
          if (event.target !== event.currentTarget) return;
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            event.currentTarget.close();
        }}
      >
        <div className="blog-drawer-top">
          <a href="/">{navigation.author.siteTitle}</a>
          <button
            type="button"
            aria-label="Close sidebar"
            onClick={() => dialog.current?.close()}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <div className="blog-drawer-content">
          <section className="blog-author" aria-label="作者">
            <p className="blog-author-name">{navigation.author.name}</p>
            <p>{navigation.author.description}</p>
          </section>
          <nav className="blog-site-stats" aria-label="全站統計">
            <a href="/archives/" data-stat="posts">
              <strong>{navigation.stats.posts}</strong>
              <span>文章</span>
            </a>
            <a href="/series/" data-stat="series">
              <strong>{navigation.stats.series}</strong>
              <span>系列</span>
            </a>
            <a href="/tags/" data-stat="tags">
              <strong>{navigation.stats.tags}</strong>
              <span>標籤</span>
            </a>
          </nav>
          <button
            type="button"
            className="blog-nav-search"
            onClick={requestBlogSearch}
          >
            <Search size={15} aria-hidden="true" />
            搜尋文章<kbd>⌘ / Ctrl K</kbd>
          </button>
          <nav className="blog-nav-section" aria-label="探索">
            <h2>探索</h2>
            {[
              ['最新文章', '/'],
              ['文章分類', '/categories/'],
              ['文章標籤', '/tags/'],
              ['文章歸檔', '/archives/'],
              ['主題', '/topics/'],
              ['系列文章', '/series/'],
              ['關於作者', '/about/'],
            ].map(([title, url]) => (
              <a
                key={url}
                href={url}
                aria-current={active(url) ? 'page' : undefined}
              >
                {title}
              </a>
            ))}
          </nav>
          <nav className="blog-nav-section" aria-label="主題">
            <h2>主題</h2>
            {navigation.topics.map((topic) => (
              <a
                key={topic.slug}
                href={topic.url}
                aria-current={active(topic.url) ? 'page' : undefined}
              >
                <span>{topic.title}</span>
                <small>{topic.count}</small>
              </a>
            ))}
            <a href="/tags/" className="blog-nav-more">
              所有標籤 →
            </a>
          </nav>
          {navigation.currentSeries && (
            <nav
              className="blog-nav-section blog-current-series"
              aria-label="目前系列"
            >
              <h2>目前系列</h2>
              <p className="blog-series-name">
                {navigation.currentSeries.title}
              </p>
              <ol>
                {navigation.currentSeries.articles.map((post) => (
                  <li key={post.id}>
                    <a
                      href={post.url}
                      aria-current={active(post.url) ? 'page' : undefined}
                    >
                      {post.seriesLabel}
                    </a>
                  </li>
                ))}
              </ol>
              <a href={navigation.currentSeries.url} className="blog-nav-more">
                查看完整系列 →
              </a>
            </nav>
          )}
        </div>
        <footer className="blog-drawer-footer">
          <a href="/rss.xml">RSS</a>
          <a
            href="https://github.com/coldnew"
            target="_blank"
            rel="noopener noreferrer"
          >
            GitHub
          </a>
          <a
            href="https://www.linkedin.com/in/coldnew/"
            target="_blank"
            rel="noopener noreferrer"
          >
            LinkedIn
          </a>
        </footer>
      </dialog>
      <PagefindSearchDialog
        open={searchOpen}
        onOpenChange={(value) => {
          setSearchOpen(value);
          if (!value) searchReturn.current?.focus();
        }}
        links={[
          ['最新文章', '/'],
          ['文章分類', '/categories/'],
          ['文章標籤', '/tags/'],
          ['文章歸檔', '/archives/'],
          ['主題', '/topics/'],
          ['系列文章', '/series/'],
          ['關於作者', '/about/'],
        ]}
      />
    </>
  );
}
