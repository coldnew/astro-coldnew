import { describe, expect, it } from 'vitest';
import {
  breadcrumb,
  makeSnippet,
  readableText,
  type SearchablePage,
  searchPages,
} from './quick-search';

const page = (
  id: string,
  title: string,
  markdown = '',
  extra: Partial<SearchablePage> = {}
): SearchablePage => ({
  id,
  title,
  path: `w/${id}.mdx`,
  workspaceId: 'w',
  markdown,
  modifiedAt: '2026-11-01T00:00:00Z',
  ...extra,
});

describe('readableText', () => {
  it('keeps reader-visible words and drops MDX syntax', () => {
    const text = readableText(
      [
        "import X from './x'",
        '## 標題 **粗體**',
        '{/* hidden comment */}',
        '<Callout type="note">提醒文字</Callout>',
        '- 項目 [連結文字](https://example.com/secret-url)',
        '```js',
        'const codeOnly = 1;',
        '```',
      ].join('\n')
    );
    expect(text).toBe('標題 粗體 提醒文字 項目 連結文字');
    expect(readableText('```js\nconst codeOnly = 1;\n```', true)).toBe(
      'const codeOnly = 1;'
    );
  });
});

describe('searchPages', () => {
  const pages = [
    page('a', 'Rust 筆記', 'Ownership and borrowing.'),
    page('b', '雜記', '今天研究 Rust 的 async 與 tokio。', {
      modifiedAt: '2026-11-05T00:00:00Z',
    }),
    page('c', 'Rust', 'exact title'),
    page('d', 'Deleted Rust', '', { deletedAt: '2026-11-02T00:00:00Z' }),
    page('e', 'Code', '```rust\nfn tokio_main() {}\n```'),
    page('f', 'Tagged', 'nothing', { tags: ['embedded'] }),
  ];

  it('ranks exact and title matches before body matches', () => {
    expect(searchPages(pages, 'rust').map((r) => r.page.id)).toEqual([
      'c',
      'a',
      'b',
    ]);
  });

  it('requires every keyword and explains body hits with a snippet', () => {
    const [hit, ...rest] = searchPages(pages, 'rust tokio');
    expect(rest).toEqual([]);
    expect(hit.page.id).toBe('b');
    expect(hit.snippet).toEqual({
      before: '今天研究 ',
      match: 'Rust',
      after: ' 的 async 與 tokio。',
    });
  });

  it('searches fenced code only when asked, and tags and paths', () => {
    expect(searchPages(pages, 'tokio_main')).toEqual([]);
    expect(
      searchPages(pages, 'tokio_main', { includeCode: true })[0].page.id
    ).toBe('e');
    expect(searchPages(pages, 'embedded')[0].page.id).toBe('f');
    expect(searchPages(pages, '   ')).toEqual([]);
  });

  it('can match titles only for link pickers', () => {
    expect(
      searchPages(pages, 'rust', { titleOnly: true }).map((r) => r.page.id)
    ).toEqual(['c', 'a']);
  });

  it('prefers the current workspace among equal matches', () => {
    const shared = [
      page('x', 'Rust', '', {
        workspaceId: 'other',
        modifiedAt: '2026-11-09T00:00:00Z',
      }),
      page('y', 'Rust', ''),
    ];
    expect(
      searchPages(shared, 'rust', { preferWorkspace: 'w' }).map(
        (r) => r.page.id
      )
    ).toEqual(['y', 'x']);
  });

  it('matches full-width input and case-insensitively', () => {
    expect(searchPages(pages, 'ＲＵＳＴ')[0].page.id).toBe('c');
  });
});

describe('helpers', () => {
  it('builds bounded snippets', () => {
    const text = `${'a'.repeat(100)}needle${'b'.repeat(200)}`;
    const snippet = makeSnippet(text, 'needle');
    expect(snippet?.before.startsWith('…')).toBe(true);
    expect(snippet?.after.endsWith('…')).toBe(true);
    expect(snippet?.match).toBe('needle');
    expect(makeSnippet('abc', 'zzz')).toBeUndefined();
  });

  it('lists parents and survives cycles', () => {
    const root = page('r', 'Root');
    const mid = page('m', 'Mid', '', { parentId: 'r' });
    const leaf = page('l', 'Leaf', '', { parentId: 'm' });
    expect(breadcrumb(leaf, [root, mid, leaf])).toEqual(['Root', 'Mid']);
    const x = page('x', 'X', '', { parentId: 'y' });
    const y = page('y', 'Y', '', { parentId: 'x' });
    expect(breadcrumb(x, [x, y])).toEqual(['Y']);
  });
});

it('a term in a heading ranks above the same term in passing', () => {
  const page = (id: string, markdown: string) => ({
    id,
    title: id,
    path: `${id}.mdx`,
    workspaceId: 'w',
    modifiedAt: id === 'mention' ? '2026-12-02' : '2026-12-01',
    markdown,
  });
  const results = searchPages(
    [
      page('mention', 'We once used tokio here.'),
      page('section', '## Tokio runtime\n\nNotes.'),
    ],
    'tokio'
  );
  expect(results.map((result) => result.page.id)).toEqual([
    'section',
    'mention',
  ]);
});
