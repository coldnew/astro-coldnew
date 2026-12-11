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
      // rehypeCode sets `class` as a string; handle both `class` and `className`
      const classValue = props.className || props.class;
      const classStr = Array.isArray(classValue)
        ? classValue.join(' ')
        : (classValue as string) || '';
      const className = classStr.split(/\s+/).filter(Boolean);

      const isShiki = classStr.includes('shiki');
      if (!isShiki) return;

      // Add fumadocs pre inner classes (min-w-full w-max *:flex *:flex-col)
      if (!className.includes('min-w-full')) className.push('min-w-full');
      if (!className.includes('w-max')) className.push('w-max');
      if (!className.includes('*:flex')) className.push('*:flex');
      if (!className.includes('*:flex-col')) className.push('*:flex-col');
      delete props.class;
      props.className = className;

      // Skip if already wrapped
      if (parent && (parent as Element).tagName === 'figure') return;
      if (parent && (parent as Element).tagName === 'div') {
        const grandParent = (parent as any).parent;
        if (grandParent && grandParent.tagName === 'figure') return;
      }

      // fumadocs figure classes (no title, no tab):
      // my-4 bg-fd-card rounded-xl shiki relative border shadow-sm not-prose overflow-hidden text-sm
      const figure: Element = {
        type: 'element',
        tagName: 'figure',
        properties: {
          className: [
            'my-4',
            'bg-fd-card',
            'rounded-xl',
            'shiki',
            'relative',
            'border',
            'shadow-sm',
            'not-prose',
            'overflow-hidden',
            'text-sm',
          ],
        },
        children: [],
      };

      // fumadocs copy button: outer div has positioning, inner button has buttonVariants(size=icon-xs)
      // Actions wrapper div: absolute top-3 right-2 z-2 backdrop-blur-lg rounded-lg text-fd-muted-foreground
      // CopyButton: buttonVariants base + size=icon-xs + hover:text-fd-accent-foreground
      const copyButtonInner: Element = {
        type: 'element',
        tagName: 'button',
        properties: {
          type: 'button',
          className: [
            'inline-flex',
            'items-center',
            'justify-center',
            'rounded-md',
            'p-1',
            'text-sm',
            'font-medium',
            'transition-colors',
            'duration-100',
            'disabled:pointer-events-none',
            'disabled:opacity-50',
            'focus-visible:outline-none',
            'focus-visible:ring-2',
            'focus-visible:ring-fd-ring',
            '[&_svg]:size-4',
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
              strokeWidth: '2',
              strokeLinecap: 'round',
              strokeLinejoin: 'round',
              ariaHidden: 'true',
              className: ['lucide', 'lucide-clipboard'],
            },
            children: [
              {
                type: 'element',
                tagName: 'rect',
                properties: {
                  width: 8,
                  height: 4,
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
      };

      // Actions wrapper div (no title): absolute positioning container for copy button
      const copyButton: Element = {
        type: 'element',
        tagName: 'div',
        properties: {
          className: [
            'absolute',
            'top-3',
            'right-2',
            'z-2',
            'backdrop-blur-lg',
            'rounded-lg',
            'text-fd-muted-foreground',
          ],
        },
        children: [copyButtonInner],
      };

      // fumadocs viewport div:
      // text-[0.8125rem] py-3.5 overflow-auto max-h-[600px] fd-scroll-container
      // focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-fd-ring
      // --padding-right: calc(var(--spacing) * 8) (when no title)
      const wrapper: Element = {
        type: 'element',
        tagName: 'div',
        properties: {
          role: 'region',
          tabIndex: 0,
          className: [
            'text-[0.8125rem]',
            'py-3.5',
            'overflow-auto',
            'max-h-[600px]',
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
