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
  vi.mocked(codeToHast)
    .mockRejectedValueOnce(
      new TypeError(
        "Cannot read properties of undefined (reading 'startIndex')"
      )
    )
    .mockResolvedValueOnce({ type: 'root', children: [highlighted] });
  const tree: Root = { type: 'root', children: [failed, working] };
  await rehypeShiki()(tree);
  expect(failed.children).toEqual(original);
  expect(failed.properties.title).toBe('example.ts');
  expect(working.properties.className).toEqual(['shiki']);
});
