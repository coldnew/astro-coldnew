import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { rehypeHeadingIds } from '@astrojs/markdown-remark';
import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, expect, test } from 'vitest';
import { extractPage } from '../../../scripts/content/page-index.mjs';
import { remarkPageLinks } from './remark-page-links';

const root = mkdtempSync(path.join(os.tmpdir(), 'page-links-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));
mkdirSync(path.join(root, 'blog'));
const target =
  '---\nid: guide\ntitle: Guide\npublished: true\n---\n\n## 安裝 `npm` 套件\n\n## 安裝 `npm` 套件\n';
writeFileSync(path.join(root, 'blog', 'guide.mdx'), target);

const render = async (source: string) => {
  const { default: Content } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [[remarkPageLinks, { root: path.join(root, 'blog') }]],
    rehypePlugins: [rehypeHeadingIds],
  } as never);
  return renderToStaticMarkup(createElement(Content));
};

test('page links keep a heading fragment, and index slugs match heading ids', async () => {
  const [, second] = extractPage(
    target.replace(/^---[\s\S]*?---\n/, '')
  ).headings;
  expect(second.slug).toBe('安裝-npm-套件-1');
  const html = await render(
    `[Guide](page:guide) and [setup](page:guide#${second.slug})`
  );
  expect(html).toContain('href="/blog/guide/"');
  expect(html).toContain(`href="/blog/guide/#${encodeURI(second.slug)}"`);
  // The id the Blog gives that heading is the same slug.
  const page = await render(target.replace(/^---[\s\S]*?---\n/, ''));
  expect(page).toContain(`id="${second.slug}"`);
  await expect(render('[x](page:missing#a)')).rejects.toThrow(
    'Unknown page link: page:missing#a'
  );
});

test('every path segment is slugged the same way', async () => {
  mkdirSync(path.join(root, 'blog', 'Series'), { recursive: true });
  writeFileSync(
    path.join(root, 'blog', 'Series', 'Part One.mdx'),
    '---\nid: part\ntitle: Part\npublished: true\n---\n\nHi\n'
  );
  expect(await render('[p](page:part)')).toContain(
    'href="/blog/series/part-one/"'
  );
});
