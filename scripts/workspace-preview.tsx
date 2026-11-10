import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { evaluate } from '@mdx-js/mdx';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import rehypeSlug from 'rehype-slug';
import remarkGfm from 'remark-gfm';
import { visit } from 'unist-util-visit';
import { rehypeCodeFigure } from '../astro/mdx/src/rehype-code-figure';
import { rehypeMermaid } from '../astro/mdx/src/rehype-mermaid';
import { rehypeShiki } from '../astro/mdx/src/rehype-shiki';
import { remarkAnnotations } from '../astro/mdx/src/remark-annotations';
import { remarkKnowledgeAlerts } from '../astro/mdx/src/remark-knowledge-alerts';
import { remarkMath } from '../astro/mdx/src/remark-math';
import { remarkRegistryComponents } from '../astro/mdx/src/remark-registry-components';
import { remarkVideoEmbeds } from '../astro/mdx/src/remark-video-embeds';
import { readFinanceView } from '../src/components/cms/finance-model';
import { THEME_BOOT_SCRIPT } from '../src/components/cms/theme';
import { ExportedAnnotations } from '../src/components/ExportedAnnotations';
import { FinanceView } from '../src/components/FinanceView';
import { parseKnowledge } from '../src/lib/knowledge-syntax';
import { publicAnnotations } from '../src/lib/page-notes.mjs';
import mdxComponents from '../src/mdx-components';
import { CURRENCIES } from './finance-currencies.mjs';

export async function renderWorkspacePreview(
  page: any,
  { root, finance, snapshot }: any,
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
            ['src', 'href', 'poster', 'avatar', 'image', 'video'].includes(
              attribute.name
            ) &&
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
          <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
          {assets.css.map((href) => (
            <link key={href} rel="stylesheet" href={href} />
          ))}
          <style>
            {
              'body{margin:0;padding:24px;background:var(--color-fd-background);color:var(--color-fd-foreground)}main{max-width:800px;margin:auto}img,video,iframe{max-width:100%}pre{overflow:auto}a{overflow-wrap:anywhere}'
            }
          </style>
        </head>
        <body>
          <main>
            {snapshot && (
              <p role="status">
                固定公開快照內容預覽 · {snapshot.hash.slice(0, 10)} ·
                尚未確認線上部署狀態
              </p>
            )}
            <h1>{page.frontmatter.title}</h1>
            <article className="prose max-w-none">
              <Content components={components} />
              <ExportedAnnotations
                entries={
                  snapshot
                    ? page.frontmatter.publicAnnotations
                    : publicAnnotations(page.frontmatter.annotations)
                }
              />
            </article>
          </main>
          <script type="module" src={assets.script} />
        </body>
      </html>
    )
  );
}
