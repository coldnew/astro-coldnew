import { createElement, isValidElement } from 'react';
import ReactDOM from 'react-dom/server';

async function check(Component: any, _props: any, _slots: any = {}) {
  return Boolean(Component?.[Symbol.for('mdx-component')]);
}

function renderSlotChildren(children: any) {
  const stringChildren = Array.isArray(children)
    ? children.flat(Number.POSITIVE_INFINITY)
    : children;
  const slotHtml =
    Array.isArray(stringChildren) &&
    stringChildren.every(
      (item) => typeof item === 'string' || item instanceof String
    )
      ? stringChildren.join('')
      : typeof stringChildren === 'string'
        ? stringChildren
        : stringChildren instanceof String ||
            (stringChildren != null &&
              typeof stringChildren === 'object' &&
              !isValidElement(stringChildren) &&
              stringChildren.toString !== Object.prototype.toString)
          ? String(stringChildren)
          : null;

  if (slotHtml == null) {
    return children;
  }

  return createElement('astro-slot', {
    // biome-ignore lint/security/noDangerouslySetInnerHtml: Astro slots are already-rendered HTML from the compiler.
    dangerouslySetInnerHTML: { __html: slotHtml },
  });
}

async function renderToStaticMarkup(
  Component: any,
  props: Record<string, any> = {},
  { default: children = null }: any = {}
) {
  const renderedChildren = renderSlotChildren(children);
  const vnode = createElement(Component, props, renderedChildren);
  const html = ReactDOM.renderToString(vnode);
  return { html };
}

export default {
  name: 'astro:jsx',
  check,
  renderToStaticMarkup,
};
