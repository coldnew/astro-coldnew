import { evaluate } from '@mdx-js/mdx';
import type { SlateElement } from '@yoopta/editor';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { githubAvatar } from '../lib/github-card';
import mdxComponents from '../mdx-components';
import { loadMdx, saveMdx } from './cms/mdx-adapter';
import { GitHubCard } from './GitHubCard';

const hash = 'a'.repeat(64);
test('GitHub cards load visually, keep original MDX and preserve unsupported syntax', () => {
  const source = `Before\n\n<GitHubCard   url="https://github.com/coldnew/example" stars="0" avatar="/blog/_github/${hash}.webp" align="center" />\n\n<GitHubCard url="https://github.com/a/b" custom="keep" />\n\n<GitHubCard url={repo.url} />\n`;
  const loaded = loadMdx(source);
  expect(Object.values(loaded.value).map((block) => block.type)).toEqual([
    'Paragraph',
    'KnowledgeGitHubCard',
    'KnowledgeSource',
    'KnowledgeSource',
  ]);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
  const block = Object.values(loaded.value).find(
    (block) => block.type === 'KnowledgeGitHubCard'
  );
  if (!block) throw new Error('No GitHub block');
  const root = block.value[0] as SlateElement;
  root.props = { ...root.props, width: 'wide' };
  const saved = saveMdx(loaded.value, loaded.session);
  expect(saved).toContain('width="wide"');
  expect(saved).toContain('stars="0"');
  expect(saved).toContain('custom="keep"');
  expect(saved).toContain('url={repo.url}');
});
test('the shared public MDX registry renders escaped static HTML, copied avatar and working links without scripts', async () => {
  const source = `<GitHubCard url="https://github.com/coldnew/example" description="&lt;script&gt;not code&lt;/script&gt;" stars="1234" forks="0" language="Rust" license="MIT" avatar="/blog/_assets/${hash}.webp" fetchedAt="2026-11-10T00:00:00Z" archived align="center" />`;
  const { default: Content } = await evaluate(source, { ...runtime });
  const html = renderToStaticMarkup(
    createElement(Content, { components: mdxComponents })
  );
  expect(html).toContain('github-card');
  expect(html).toContain('data-align="center"');
  expect(html).toContain(
    '<span class="github-card-owner">coldnew</span><span class="github-card-slash">/</span><strong class="github-card-repo">example</strong>'
  );
  expect(html).toContain('github-card-language-color');
  expect(html).toContain('#dea584');
  expect(html).toContain('1.2K');
  expect(html).toContain('0 forks');
  expect(html).toContain('/stargazers');
  expect(html).toContain('/forks');
  expect(html).toContain('2026-11-10');
  expect(html).toContain('Archived');
  expect(html).toContain(`src="/blog/_assets/${hash}.webp"`);
  expect(html).toContain('&lt;script&gt;not code&lt;/script&gt;');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('api.github.com');
});
test('unsafe or remote avatars are omitted and local snapshot preview images remain usable', () => {
  for (const value of [
    'https://avatars.githubusercontent.com/u/1',
    '//evil.test/x',
    'javascript:alert(1)',
    `https://notes.invalid/api/workspace/assets?path=_github%2F${hash}.webp`,
    '/api/workspace/assets?path=../secret',
  ])
    expect(githubAvatar(value)).toBeUndefined();
  const url = `/api/workspace/publication-asset?snapshot=${hash}&asset=${encodeURIComponent(`_assets/${hash}.webp`)}`;
  expect(githubAvatar(url)).toBe(url);
  const html = renderToStaticMarkup(
    createElement(GitHubCard, {
      url: 'https://github.com/a/b',
      avatar: 'https://evil.test/tracker.png',
    })
  );
  expect(html).not.toContain('<img');
  expect(html).not.toContain('evil.test');
});
