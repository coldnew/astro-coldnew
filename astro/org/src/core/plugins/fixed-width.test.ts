import type { Element, Root } from 'hast';
import { describe, expect, it } from 'vitest';
import { rehypeFixedWidth } from './fixed-width';

describe('rehypeFixedWidth', () => {
  it('should convert fixed-width pre to code block', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'pre',
          properties: { className: ['fixed-width'] },
          children: [{ type: 'text', value: 'git clone https://example.com' }],
        },
      ],
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transformer = rehypeFixedWidth() as any;
    transformer(tree);

    expect(tree.children[0]).toMatchObject({
      type: 'element',
      tagName: 'pre',
    });
    const pre = tree.children[0] as Element;
    expect(pre.children[0]).toMatchObject({
      type: 'element',
      tagName: 'code',
    });
    const code = pre.children[0] as Element;
    expect(code.properties?.className).toBeUndefined();
  });

  it('should handle multiple fixed-width lines', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'pre',
          properties: { className: ['fixed-width'] },
          children: [{ type: 'text', value: 'line 1\nline 2' }],
        },
      ],
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transformer = rehypeFixedWidth() as any;
    transformer(tree);

    const pre = tree.children[0] as Element;
    const code = pre.children[0] as Element;
    expect((code.children[0] as any).value).toBe('line 1\nline 2');
  });

  it('should ignore pre without fixed-width class', () => {
    const tree: Root = {
      type: 'root',
      children: [
        {
          type: 'element',
          tagName: 'pre',
          properties: { className: ['other'] },
          children: [{ type: 'text', value: 'content' }],
        },
      ],
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const transformer = rehypeFixedWidth() as any;
    transformer(tree);

    expect((tree.children[0] as Element).tagName).toBe('pre');
    expect((tree.children[0] as Element).properties?.className).toContain(
      'other'
    );
  });
});
