import type { Root } from 'hast';
import { describe, expect, it } from 'vitest';
import { rehypeShiki } from '../../astro/mdx/src/rehype-shiki';
import { treeHints } from './code-decoration';
import { extraGrammars } from './code-grammars';
import { highlightCode } from './code-highlighter';
import { languageLoaders } from './code-languages';

const source = (tokens: Awaited<ReturnType<typeof highlightCode>>) =>
  tokens?.map((line) => line.map((token) => token.content).join('')).join('\n');
describe('legacy code highlighting', () => {
  it('loads all editor grammars and preserves literal source', async () => {
    for (const lang of [
      ...Object.keys(languageLoaders),
      ...extraGrammars.map((grammar) => grammar.name),
    ]) {
      const code = 'Name: "TODO: ([x])"\n(test [42]) // comment';
      expect(source(await highlightCode(code, lang)), lang).toBe(code);
    }
  });
  it('colors nested pairs while excluding strings and comments', async () => {
    const tokens = await highlightCode('(x ["(" ; ]\n 42])', 'cljs');
    expect(
      tokens
        ?.flat()
        .filter((t) => t.htmlAttrs?.['data-code-kind']?.startsWith('bracket'))
        .map((t) => t.content)
        .join('')
    ).toBe('([])');
    expect(source(tokens)).toBe('(x ["(" ; ]\n 42])');
  });
  it('also colors programming modes while skipping regex and multiline comments', async () => {
    const tokens = await highlightCode(
      'const x = [ /[(]/, "}" ]; /* (\n ] */',
      'js'
    );
    expect(
      tokens
        ?.flat()
        .filter((token) =>
          token.htmlAttrs?.['data-code-kind']?.startsWith('bracket')
        )
        .map((token) => token.content)
        .join('')
    ).toBe('[]');
  });
  it('keeps annotations, prompts, and tree metadata separate from source', async () => {
    const tokens = await highlightCode('root@host:/tmp # echo ok', 'console');
    expect(
      tokens
        ?.flat()
        .some((t) => t.htmlAttrs?.['data-code-kind'] === 'prompt-user')
    ).toBe(true);
    expect(
      (await highlightCode('"FIXME: fix"', 'clojure'))
        ?.flat()
        .some((t) => t.htmlAttrs?.['data-code-kind'] === 'annotation')
    ).toBe(true);
    const tree = treeHints('. <b>\n└── lib <g>');
    expect(tree).toEqual({ code: '.\n└── lib', meta: 'blue="1" green="2"' });
    if (!tree) throw new Error('Expected tree conversion');
    expect(source(await highlightCode(tree.code, 'tree', tree.meta))).toBe(
      tree.code
    );
    expect(treeHints('└── <b> bad <r>')).toBeUndefined();
    expect(await highlightCode('plain', 'unknown-language')).toBeNull();
  });
  it('shares semantic colors with static output and never emits tree hints as HTML', async () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'pre',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'code',
              properties: { className: ['language-text'] },
              children: [{ type: 'text', value: '. <b>\n└── lib <g>' }],
            },
          ],
        },
      ],
    };
    await rehypeShiki()(tree);
    const rendered = JSON.stringify(tree);
    expect(rendered).toContain('tree-green');
    expect(rendered).toContain('--shiki-light');
    expect(rendered).toContain('--shiki-dark');
    expect(rendered).not.toContain('<g>');
  });
});
