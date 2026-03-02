import type { Element, Root } from 'hast';
import type { Plugin } from 'unified';
import { visit } from 'unist-util-visit';

export const rehypeFixedWidth: Plugin<[], Root> = () => {
  return (tree) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      if (
        node.tagName === 'pre' &&
        node.properties?.className &&
        Array.isArray(node.properties.className) &&
        node.properties.className.includes('fixed-width')
      ) {
        const textContent = getNodeText(node);
        const codeNode: Element = {
          type: 'element',
          tagName: 'pre',
          properties: {},
          children: [
            {
              type: 'element',
              tagName: 'code',
              properties: {},
              children: [{ type: 'text', value: textContent }],
            },
          ],
        };
        if (parent && index !== undefined) {
          parent.children[index] = codeNode;
        }
      }
    });
  };
};

function getNodeText(node: Element): string {
  let text = '';
  for (const child of node.children || []) {
    if (child.type === 'text') {
      text += child.value;
    } else if (child.type === 'element') {
      text += getNodeText(child);
    }
  }
  return text;
}
