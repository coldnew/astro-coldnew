import type { ReactNode } from 'react';
import type { BlogNavigationData } from '../lib/blog-navigation';
import { Toc, type TocItem } from './ArticleToc';
import { BlogHeader } from './BlogHeader';
import { BlogNavigation } from './BlogNavigation';
import { BlogThemeSelect } from './BlogThemeSelect';
import '../styles/blog-navigation.css';
import '../styles/blog-ios.css';

type Props = {
  children: ReactNode;
  navigation: BlogNavigationData;
  pathname: string;
  toc?: TocItem[];
  kind?: 'article' | 'listing';
};
export function BlogFrame({
  children,
  navigation,
  pathname,
  toc = [],
  kind = 'listing',
}: Props) {
  return (
    <div className={`blog-frame blog-frame-${kind}`}>
      <a className="blog-skip-link" href="#main-content">
        跳至正文
      </a>
      <BlogNavigation navigation={navigation} pathname={pathname} />
      <BlogHeader pathname={pathname} />
      <main id="main-content" tabIndex={-1} className="docs-main">
        <div
          className={
            kind === 'article'
              ? 'docs-reading-layout mx-auto'
              : 'blog-list-layout'
          }
        >
          <div
            className={
              kind === 'article'
                ? 'docs-article-column min-w-0 px-4 py-6 md:px-6 md:pt-8 xl:px-8 xl:pt-14'
                : 'blog-list-column'
            }
          >
            <Toc items={toc} compact />
            <article className="min-w-0 flex-1">{children}</article>
          </div>
          {kind === 'article' && <Toc items={toc} />}
        </div>
      </main>
      <footer className="blog-page-footer">
        <span>{`© 2012–${new Date().getFullYear()} Yen-Chin, Lee`}</span>
        <span aria-hidden="true">·</span>
        <a
          href="https://creativecommons.org/licenses/by-nc-sa/4.0/deed.zh-hant"
          target="_blank"
          rel="license noopener noreferrer"
        >
          CC BY-NC-SA 4.0
        </a>
        <span aria-hidden="true">·</span>
        <a href="/LICENSE.txt" rel="license">
          No Claude
        </a>
        <span aria-hidden="true">·</span>
        <BlogThemeSelect />
        <span aria-hidden="true">·</span>
        <a href="/rss.xml">RSS</a>
        <span aria-hidden="true">·</span>
        <a href="/writing-principles/">寫作原則</a>
        <span aria-hidden="true">·</span>
        <span>
          {'Powered by '}
          <a
            href="https://github.com/coldnew/astro-coldnew"
            target="_blank"
            rel="noopener noreferrer"
          >
            astro-coldnew
          </a>
        </span>
      </footer>
    </div>
  );
}
