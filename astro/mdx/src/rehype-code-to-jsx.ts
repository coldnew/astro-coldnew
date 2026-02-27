import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';

/**
 * Rehype plugin to convert shiki code block figures to mdxJsxFlowElement
 * This wraps them with fumadocs CodeBlock component
 */
export function rehypeCodeToJsx() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      // Find figure.shiki elements
      if (
        node.tagName === 'figure' &&
        node.properties?.className &&
        (Array.isArray(node.properties.className)
          ? node.properties.className.includes('shiki')
          : typeof node.properties.className === 'string' &&
            node.properties.className.includes('shiki'))
      ) {
        // Convert the figure element to mdxJsxFlowElement
        // This makes it use the MDX component mapping
        if (parent && typeof index === 'number') {
          const jsxElement: any = {
            type: 'mdxJsxFlowElement',
            name: 'figure',
            attributes: convertPropertiesToAttributes(node.properties),
            children: node.children,
            data: { _mdxExplicitJsx: true },
          };

          parent.children[index] = jsxElement;
        }
      }
    });
  };
}

function convertPropertiesToAttributes(properties: any): any[] {
  const attributes: any[] = [];

  for (const [key, value] of Object.entries(properties)) {
    // Convert HTML attributes to React props
    let propName = key;
    if (key === 'class') {
      propName = 'className';
    } else if (key === 'tabindex') {
      propName = 'tabIndex';
    }

    attributes.push({
      type: 'mdxJsxAttribute',
      name: propName,
      value: value,
    });
  }

  return attributes;
}
