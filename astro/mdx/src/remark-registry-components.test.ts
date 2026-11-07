import { rehypeHeadingIds } from '@astrojs/markdown-remark';
import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import rehypeSlug from 'rehype-slug';
import { expect, test } from 'vitest';
import { TableOfContents } from '../../../src/components/TableOfContents';
import { remarkRegistryComponents } from './remark-registry-components';

const render = async (source: string, ids: unknown = rehypeSlug) => {
  const { default: Content } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [remarkRegistryComponents],
    rehypePlugins: [ids],
  } as never);
  return renderToStaticMarkup(
    createElement(Content, { components: { TableOfContents } })
  );
};

test('the table of contents links to the ids the headings render with', async () => {
  const html = await render(
    '<TableOfContents depth="2" />\n\n# 標題\n\n## 安裝 `npm`\n\n### 太深\n\n## 安裝 `npm`\n'
  );
  expect(html).toContain('href="#標題"');
  expect(html).toContain('href="#安裝-npm"');
  expect(html).toContain('href="#安裝-npm-1"');
  expect(html).toContain('id="安裝-npm-1"');
  expect(html).not.toContain('太深</a>');
  expect(html).toContain('<p class="toc-block-title">目錄</p>');
});

test('unknown props keep the source as written and show no list', async () => {
  const html = await render('<TableOfContents extra="x" />\n\n## A\n');
  expect(html).toContain('加入標題後');
});

test('Astro heading ids match too', async () => {
  const html = await render(
    '<TableOfContents />\n\n## C++ 與 Rust：比較\n\n## C++ 與 Rust：比較\n',
    rehypeHeadingIds
  );
  const links = [...html.matchAll(/href="#([^"]+)"/g)].map((m) => m[1]);
  const ids = [...html.matchAll(/<h2 id="([^"]+)"/g)].map((m) => m[1]);
  expect(links).toEqual(ids);
  expect(links).toHaveLength(2);
});
