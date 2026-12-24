import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import { rehypeCodeFigure } from '../../astro/mdx/src/rehype-code-figure';
import { rehypeMermaid } from '../../astro/mdx/src/rehype-mermaid';
import { rehypeShiki } from '../../astro/mdx/src/rehype-shiki';
import { remarkAnnotations } from '../../astro/mdx/src/remark-annotations';
import { remarkKnowledgeAlerts } from '../../astro/mdx/src/remark-knowledge-alerts';
import { remarkMath } from '../../astro/mdx/src/remark-math';
import { remarkRegistryComponents } from '../../astro/mdx/src/remark-registry-components';
import { remarkVideoEmbeds } from '../../astro/mdx/src/remark-video-embeds';
import { ArticleHeader } from '../../src/components/ArticleHeader';
import { readFinanceView } from '../../src/components/cms/finance-model';
import { ExportedAnnotations } from '../../src/components/ExportedAnnotations';
import { FinanceView } from '../../src/components/FinanceView';
import { BLOG_THEME_BOOT } from '../../src/lib/blog-theme';
import { parseKnowledge } from '../../src/lib/knowledge-syntax';
import { publicAnnotations } from '../../src/lib/page-notes.mjs';
import mdxComponents from '../../src/mdx-components';
import { CURRENCIES } from '../finance/finance-currencies.mjs';

export async function renderWorkspacePreview(
  page: any,
  { root, finance, snapshot, back }: any,
  assets: { css: string[]; script: string }
) {
  function workspaceReferences() {
    return (tree: any) => {
      const rewrite = (url: string) => {
        if (snapshot) {
          if (url.startsWith('page:')) {
            const [id, fragment] = url.slice(5).split(/#(.*)/s);
            return snapshot.links[id]
              ? snapshot.links[id] + (fragment ? `#${fragment}` : '')
              : '#unpublished-page';
          }
          if (url.startsWith('/blog/_assets/')) {
            const asset = url.slice('/blog/'.length).split(/[?#]/)[0];
            const fragment = url.split('#')[1];
            return `/api/workspace/publication-asset?snapshot=${snapshot.hash}&asset=${encodeURIComponent(asset)}${fragment ? `#${fragment}` : ''}`;
          }
          if (/^(?:[a-z]+:|\/|#)/i.test(url)) return url;
          return '#missing-snapshot-asset';
        }
        if (url.startsWith('page:')) {
          const [id, fragment] = url.slice(5).split(/#(.*)/s);
          return `/preview?page=${encodeURIComponent(id)}${fragment ? `#${fragment}` : ''}`;
        }
        if (
          url.startsWith('/blog/_twitter/') ||
          url.startsWith('/blog/_offline/')
        )
          return `/api/workspace/assets?path=${encodeURIComponent(url.slice(6))}`;
        if (/^(?:[a-z]+:|\/|#)/i.test(url)) return url;
        const [file, suffix = ''] = url.split(/(?=[?#])/);
        const relative = path.posix.normalize(
          path.posix.join(
            path.posix.dirname(page.path),
            decodeURIComponent(file)
          )
        );
        return `/api/workspace/assets?path=${encodeURIComponent(relative)}${suffix.startsWith('#') ? suffix : ''}`;
      };
      visit(tree, ['image', 'link', 'definition'], (node: any) => {
        node.url = rewrite(node.url);
      });
      visit(tree, ['mdxJsxFlowElement', 'mdxJsxTextElement'], (node: any) => {
        for (const attribute of node.attributes)
          if (
            [
              'src',
              'href',
              'poster',
              'avatar',
              'image',
              'video',
              'darkImage',
            ].includes(attribute.name) &&
            typeof attribute.value === 'string'
          )
            attribute.value =
              !snapshot &&
              ((attribute.name === 'avatar' &&
                /^\/blog\/_(?:twitter|github)\//.test(attribute.value)) ||
                (attribute.name === 'image' &&
                  attribute.value.startsWith('/blog/_bookmarks/')))
                ? `/api/workspace/assets?path=${encodeURIComponent(attribute.value.slice(6))}`
                : rewrite(attribute.value);
          else if (
            attribute.name === 'photos' &&
            typeof attribute.value === 'string'
          )
            attribute.value = attribute.value
              .split(/\s+/)
              .filter(Boolean)
              .map(rewrite)
              .join(' ');
      });
    };
  }
  const defaultMonth = new Date()
    .toLocaleDateString('sv-SE', { timeZone: 'Asia/Taipei' })
    .slice(0, 7);
  const financeSnapshots = new Map<string, any>();
  if (finance && page.markdown.includes('FinanceView')) {
    const months = new Set<string>();
    const collect = (node: any) => {
      const props = readFinanceView(node);
      if (props) months.add(props.month || defaultMonth);
      for (const child of node.children || []) collect(child);
    };
    collect(parseKnowledge(page.markdown));
    for (const month of months)
      financeSnapshots.set(month, await finance.snapshot(page, month));
  }
  const components = {
    ...mdxComponents,
    FinanceView: ({ month = defaultMonth, currency = 'TWD' }: any) => (
      <FinanceView
        data={financeSnapshots.get(month)}
        currency={Object.hasOwn(CURRENCIES, currency) ? currency : 'TWD'}
      />
    ),
  };
  const { default: Content } = await evaluate(page.markdown, {
    ...runtime,
    baseUrl: pathToFileURL(path.join(root, page.path)),
    format: page.path.endsWith('.md') ? 'md' : 'mdx',
    remarkPlugins: [
      [
        remarkAnnotations,
        { entries: snapshot ? page.frontmatter.publicAnnotations : [] },
      ],
      remarkGfm,
      remarkKnowledgeAlerts,
      remarkVideoEmbeds,
      remarkRegistryComponents,
      remarkMath,
      workspaceReferences,
    ],
    rehypePlugins: [rehypeSlug, rehypeMermaid, rehypeShiki, rehypeCodeFigure],
  });
  const body = (
    <>
      {/* The home-screen app opens previews in place, with no browser back button. */}
      {back && (
        <p className="mb-4 text-sm">
          <a href={back}>‹ 返回筆記</a>
        </p>
      )}
      {snapshot && (
        <p role="status" className="mb-4 text-sm text-fd-muted-foreground">
          固定公開快照內容預覽 · {snapshot.hash.slice(0, 10)} ·
          線上狀態以發布面板為準
        </p>
      )}
      <ArticleHeader {...page.frontmatter} body={page.markdown} />
      <div className="prose max-w-none">
        <Content components={components} />
        <ExportedAnnotations
          entries={
            snapshot
              ? page.frontmatter.publicAnnotations
              : publicAnnotations(page.frontmatter.annotations)
          }
        />
      </div>
    </>
  );
  return (
    '<!doctype html>' +
    renderToStaticMarkup(
      <html lang="zh-TW" className="light">
        <head>
          <meta charSet="utf-8" />
          <meta name="viewport" content="width=device-width, initial-scale=1" />
          <meta name="robots" content="noindex,nofollow" />
          <title>{page.frontmatter.title || '筆記預覽'}</title>
          {/* biome-ignore lint/security/noDangerouslySetInnerHtml: trusted static theme bootstrap, never document content. */}
          <script dangerouslySetInnerHTML={{ __html: BLOG_THEME_BOOT }} />
          {assets.css.map((href) => (
            <link key={href} rel="stylesheet" href={href} />
          ))}
        </head>
        <body>
          {/* Content only: the published article's wrappers and column, no site chrome. */}
          <div className="blog-frame blog-frame-article">
            <main className="docs-main">
              <div className="docs-reading-layout mx-auto">
                <div className="docs-article-column min-w-0 px-4 py-6 md:px-6 md:pt-8 xl:px-8 xl:pt-14">
                  <article className="min-w-0 flex-1">{body}</article>
                </div>
              </div>
            </main>
          </div>
          <script type="module" src={assets.script} />
        </body>
      </html>
    )
  );
}
