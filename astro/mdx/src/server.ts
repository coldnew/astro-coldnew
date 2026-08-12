import { createElement } from 'react';
import ReactDOM from 'react-dom/server';

async function check(Component: any, _props: any, _slots: any = {}) {
  return typeof Component === 'function' || typeof Component === 'object';
}

async function renderToStaticMarkup(
  Component: any,
  props: Record<string, any> = {},
  { default: children = null }: any = {}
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
