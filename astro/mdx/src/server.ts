import { createElement } from 'react';
import ReactDOM from 'react-dom/server';

async function check(
  Component: any,
  props: any,
  { default: children = null, ...slotted }: any = {}
) {
  if (typeof Component !== 'function') return false;
  try {
    const result = await Component({ ...props, children });
    return result !== null && result !== undefined;
  } catch {
    return false;
  }
}

async function renderToStaticMarkup(
  Component: any,
  props: Record<string, any> = {},
  { default: children = null, ...slotted }: any = {}
) {
  const vnode = createElement(Component, { ...props, children });
  const html = ReactDOM.renderToString(vnode);
  return { html };
}

export default {
  name: 'astro:jsx',
  check,
  renderToStaticMarkup,
};
