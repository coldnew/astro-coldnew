import type { Element, Root } from 'hast';
import type { Plugin } from 'unified';
import { visit } from 'unist-util-visit';

export interface RehypeCodeFigureOptions {
  theme?: string;
}

export const rehypeCodeFigure: Plugin<[RehypeCodeFigureOptions?], Root> =
  () => (tree) => {
    visit(tree, 'element', (node, index, parent) => {
      if (node.tagName !== 'pre') return;

      const el = node as unknown as Element;
      const props = el.properties || {};
      const className = (props.className as string[]) || [];

      const isShiki = className.some((c: string) => c.includes('shiki'));
      if (!isShiki) return;

      // Add fumadocs-compatible classes to pre
      if (!className.includes('min-w-full')) className.push('min-w-full');
      if (!className.includes('w-max')) className.push('w-max');
      if (!className.some((c: string) => c.includes('*:flex')))
        className.push('*:flex');
      if (!className.some((c: string) => c.includes('*:flex-col')))
        className.push('*:flex-col');
      props.className = className;

      if (parent && (parent as Element).tagName === 'figure') return;
      if (parent && (parent as Element).tagName === 'div') {
        const grandParent = (parent as any).parent;
        if (grandParent && grandParent.tagName === 'figure') return;
      }

      const figClasses: (string | number)[] = [
        'my-4',
        'rounded-xl',
        'shiki',
        'bg-fd-card',
        'relative',
        'border',
        'shadow-sm',
        'not-prose',
        'overflow-hidden',
        'text-[0.8125rem]',
      ];

      const figure: Element = {
        type: 'element',
        tagName: 'figure',
        properties: {
          className: figClasses,
          dir: 'ltr',
          tabIndex: 0,
        },
        children: [],
      };

      const copyButton: Element = {
        type: 'element',
        tagName: 'button',
        properties: {
          type: 'button',
          className: [
            'absolute',
            'top-3',
            'end-3',
            'z-10',
            'p-1.5',
            'rounded-md',
            'bg-fd-muted',
            'text-fd-muted-foreground',
            'hover:bg-fd-accent',
            'hover:text-fd-accent-foreground',
          ],
          'aria-label': 'Copy Text',
        },
        children: [
          {
            type: 'element',
            tagName: 'svg',
            properties: {
              xmlns: 'http://www.w3.org/2000/svg',
              width: 16,
              height: 16,
              viewBox: '0 0 24 24',
              fill: 'none',
              stroke: 'currentColor',
              strokeWidth: 2,
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              className: 'lucide lucide-clipboard',
            },
            children: [],
          },
        ],
      };

      const wrapper: Element = {
        type: 'element',
        tagName: 'div',
        properties: {
          role: 'region',
          tabIndex: 0,
          className: [
            'overflow-auto',
            'py-3.5',
            'fd-scroll-container',
            'focus-visible:outline-none',
            'focus-visible:ring-2',
            'focus-visible:ring-inset',
            'focus-visible:ring-fd-ring',
          ],
          style: '--padding-right: calc(var(--spacing) * 8);',
        },
        children: [el],
      };

      figure.children.push(copyButton);
      figure.children.push(wrapper);

      if (parent && index !== undefined) {
        (parent as Element).children[index] = figure;
      }
    });
  };
