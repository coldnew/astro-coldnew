import type { Element, Root } from 'hast';
import { visit } from 'unist-util-visit';

/**
 * Rehype plugin to wrap shiki code blocks with copy button
 */
export function rehypeCodeToJsx() {
  return (tree: Root) => {
    visit(tree, 'element', (node: Element, index, parent) => {
      // Find pre elements
      if (node.tagName === 'pre') {
        // Wrap ALL pre elements with copy button
        if (parent && typeof index === 'number') {
          const wrapper: Element = {
            type: 'element',
            tagName: 'div',
            properties: {
              className: ['relative', 'group'],
            },
            children: [
              node,
              {
                type: 'element',
                tagName: 'button',
                properties: {
                  type: 'button',
                  className: [
                    'absolute',
                    'top-3',
                    'right-2',
                    'z-10',
                    'p-1.5',
                    'rounded-lg',
                    'bg-fd-background/80',
                    'backdrop-blur-lg',
                    'text-fd-muted-foreground',
                    'hover:text-fd-accent-foreground',
                    'transition-colors',
                  ],
                  ariaLabel: 'Copy Text',
                },
                children: [
                  {
                    type: 'element',
                    tagName: 'svg',
                    properties: {
                      xmlns: 'http://www.w3.org/2000/svg',
                      width: '16',
                      height: '16',
                      viewBox: '0 0 24 24',
                      fill: 'none',
                      stroke: 'currentColor',
                      strokeWidth: '2',
                      strokeLinecap: 'round',
                      strokeLinejoin: 'round',
                      className: ['lucide', 'lucide-clipboard'],
                      ariaHidden: 'true',
                    },
                    children: [
                      {
                        type: 'element',
                        tagName: 'rect',
                        properties: {
                          width: '8',
                          height: '4',
                          x: '8',
                          y: '2',
                          rx: '1',
                          ry: '1',
                        },
                        children: [],
                      },
                      {
                        type: 'element',
                        tagName: 'path',
                        properties: {
                          d: 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2',
                        },
                        children: [],
                      },
                    ],
                  },
                ],
              },
            ],
          };

          parent.children[index] = wrapper;
        }
      }
    });
  };
}

function _convertPropertiesToAttributes(properties: any): any[] {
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
