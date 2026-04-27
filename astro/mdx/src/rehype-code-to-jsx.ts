import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';

/**
 * Rehype plugin to ensure shiki code blocks have proper attributes.
 * Copy button and figure wrapping is handled by CodeBlock.tsx component
 * via the `pre:` mapping in mdx-components.tsx.
 */
export function rehypeCodeToJsx() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element) => {
      if (node.tagName === 'pre') {
        const props = node.properties || {};
        const className = (props.className as string[]) || [];
        const isShiki = className.some((c: string) => c.includes('shiki'));

        if (isShiki) {
          if (!props.dir) {
            props.dir = 'ltr';
          }
          node.properties = props;
        }
      }
    });
  };
}
