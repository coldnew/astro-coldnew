import type { Element, Root, Text } from 'hast';
import { visit } from 'unist-util-visit';

function extractText(node: Element): string {
  let text = '';
  for (const child of node.children) {
    if (child.type === 'text') {
      text += (child as Text).value;
    } else if (child.type === 'element') {
      text += extractText(child as Element);
    }
  }
  return text;
}

/**
 * Rehype plugin that converts mermaid fenced code blocks into
 * <div class="mermaid">…</div> elements that mermaid.js can auto-detect.
 * Must run BEFORE rehypeCode so shiki never processes mermaid blocks.
 */
export function rehypeMermaid() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      if (
        node.tagName !== 'pre' ||
        !Array.isArray(node.children) ||
        node.children.length === 0
      ) {
        return;
      }

      const code = node.children[0];
      if (code.type !== 'element' || (code as Element).tagName !== 'code') {
        return;
      }

      const codeEl = code as Element;
      const className = codeEl.properties?.className;
      const isMermaid =
        Array.isArray(className) &&
        className.some((c) => c === 'language-mermaid');

      if (!isMermaid || !parent || typeof index !== 'number') {
        return;
      }

      const chart = extractText(codeEl);

      // Replace with <pre class="mermaid"> so line breaks survive HTML minification.
      // The client-side mermaid initializer picks these up via MutationObserver.
      parent.children[index] = {
        type: 'element',
        tagName: 'pre',
        properties: { className: ['mermaid'] },
        children: [{ type: 'text', value: chart }],
      } as Element;
    });
  };
}
