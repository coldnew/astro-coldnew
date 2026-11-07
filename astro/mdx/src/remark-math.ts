import { fromHtml } from 'hast-util-from-html';
import katex from 'katex';
import type { Root, Text } from 'mdast';
import { SKIP, visit } from 'unist-util-visit';

/**
 * Math without a client script or stylesheet: ```math blocks and `$$…$$`
 * inside text become KaTeX MathML at build time. A single `$` is never
 * math, because the notes use it for prices and shell variables.
 */
function mathml(tex: string, displayMode: boolean) {
  const html = katex.renderToString(tex, {
    displayMode,
    output: 'mathml',
    throwOnError: false,
    strict: 'ignore',
  });
  return fromHtml(html, { fragment: true }).children;
}

const INLINE = /\$\$(?=\S)([^$\n]+?)\$\$/g;

export function remarkMath() {
  return (tree: Root) => {
    visit(tree, 'code', (node, index, parent) => {
      if (node.lang !== 'math' || !parent || index === undefined) return;
      parent.children.splice(index, 1, {
        type: 'mathDisplay',
        children: [],
        data: {
          hName: 'div',
          hProperties: { className: ['math-display'] },
          hChildren: mathml(node.value, true),
        },
      } as never);
    });
    visit(tree, 'text', (node: Text, index, parent) => {
      if (!parent || index === undefined || !node.value.includes('$$')) return;
      const parts: unknown[] = [];
      let last = 0;
      for (const match of node.value.matchAll(INLINE)) {
        if (match.index > last)
          parts.push({
            type: 'text',
            value: node.value.slice(last, match.index),
          });
        parts.push({
          type: 'emphasis',
          children: [],
          data: {
            hName: 'span',
            hProperties: { className: ['math-inline'] },
            hChildren: mathml(match[1], false),
          },
        });
        last = match.index + match[0].length;
      }
      if (!parts.length) return;
      if (last < node.value.length)
        parts.push({ type: 'text', value: node.value.slice(last) });
      parent.children.splice(index, 1, ...(parts as never[]));
      return [SKIP, index + parts.length];
    });
  };
}
