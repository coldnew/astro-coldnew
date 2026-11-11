import { expect, test } from 'vitest';
import { cardProps, githubCandidate, githubCardBlock } from './github-convert';
import { loadMdx, saveMdx } from './mdx-adapter';

test('only repository URLs from the selection or its link are candidates', () => {
  expect(githubCandidate(' https://github.com/coldnew/blog ')).toBe(
    'https://github.com/coldnew/blog'
  );
  expect(githubCandidate('https://github.com/coldnew/blog.git/')).toBe(
    'https://github.com/coldnew/blog'
  );
  expect(githubCandidate('專案', 'https://github.com/a/b')).toBe(
    'https://github.com/a/b'
  );
  for (const value of [
    'https://github.com/coldnew',
    'https://github.com/a/b/issues/1',
    'https://gitlab.com/a/b',
    'see https://github.com/a/b',
    '',
  ])
    expect(githubCandidate(value), value).toBeUndefined();
});

test('a card block saves as a GitHubCard with only the filled props', () => {
  const props = cardProps('https://github.com/a/b', {
    url: 'https://github.com/a/b',
    description: 'A "quoted" repo',
    stars: '12',
    forks: '',
    language: 'Rust',
    archived: false,
  });
  expect(props).toEqual({
    url: 'https://github.com/a/b',
    description: 'A "quoted" repo',
    stars: '12',
    language: 'Rust',
  });
  const block = githubCardBlock(props);
  expect(block.type).toBe('KnowledgeGitHubCard');
  const source = saveMdx({ [block.id]: block }, loadMdx('').session);
  expect(source).toContain('<GitHubCard url="https://github.com/a/b"');
  expect(source).toContain('description="A &quot;quoted&quot; repo"');
  expect(source).not.toContain('forks');
});
