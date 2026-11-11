import type { Element, Root } from 'hast';
import { codeToHast } from 'shiki';
import { expect, test, vi } from 'vitest';
import { rehypeShiki } from './rehype-shiki';

vi.mock('shiki', async (load) => ({
  ...(await load<typeof import('shiki')>()),
  codeToHast: vi.fn(),
}));

test('a tokenizer failure keeps the original code and lets other blocks finish', async () => {
  const source = '  const tag = "<script>";\n\n';
  const block = (value: string): Element => ({
    type: 'element',
    tagName: 'pre',
    properties: {},
    children: [
      {
        type: 'element',
        tagName: 'code',
        data: { meta: 'title="example.ts"' },
        properties: { className: ['language-typescript'] },
        children: [{ type: 'text', value }],
      },
    ],
  });
  const failed = block(source);
  const original = structuredClone(failed.children);
  const working = block('const other = 1;\n');
  const highlighted = {
    ...structuredClone(working),
    properties: { className: ['shiki'] },
  };
  // The failing block also fails as plain text; the other block works.
  vi.mocked(codeToHast).mockImplementation(async (code) => {
    if (code === source)
      throw new TypeError(
        "Cannot read properties of undefined (reading 'startIndex')"
      );
    return { type: 'root', children: [highlighted] };
  });
  const tree: Root = { type: 'root', children: [failed, working] };
  await rehypeShiki()(tree);
  expect(failed.children).toEqual(original);
  expect(failed.properties.title).toBe('example.ts');
  expect(working.properties.className).toEqual(['shiki']);
});

test('a language without a grammar is shown as plain text in the usual code block', async () => {
  const block: Element = {
    type: 'element',
    tagName: 'pre',
    properties: {},
    children: [
      {
        type: 'element',
        tagName: 'code',
        properties: { className: ['language-org'] },
        children: [{ type: 'text', value: 'Warning: a very long log line\n' }],
      },
    ],
  };
  const plain: Element = {
    type: 'element',
    tagName: 'pre',
    properties: { className: ['shiki'] },
    children: [],
  };
  vi.mocked(codeToHast).mockReset();
  vi.mocked(codeToHast).mockImplementation(async (_code, options) => {
    if (options.lang !== 'text')
      throw new Error('Language `org` is not included in this bundle.');
    return { type: 'root', children: [structuredClone(plain)] };
  });
  const tree: Root = { type: 'root', children: [block] };
  await rehypeShiki()(tree);
  expect(vi.mocked(codeToHast).mock.calls.at(-1)?.[1]).toMatchObject({
    lang: 'text',
  });
  expect((tree.children[0] as Element).properties.className).toContain('shiki');
});
