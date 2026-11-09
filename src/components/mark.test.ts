import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import mdxComponents from '../mdx-components';

const render = async (source: string) => {
  const { default: Content } = await evaluate(source, { ...runtime });
  return renderToStaticMarkup(
    createElement(Content, { components: mdxComponents })
  );
};

test('published MDX color marks are static HTML and preserve bold links and surrounding text', async () => {
  expect(
    await render(
      'Before <Mark color="red" bg="yellow">**[中文 link](https://example.com)**</Mark> after.'
    )
  ).toBe(
    '<p>Before <span class="note-color-red note-bg-yellow"><strong><a href="https://example.com" target="_blank" rel="noopener noreferrer">中文 link</a></strong></span> after.</p>'
  );
});

test('the public component registry never turns unknown colors into inline styles or attributes', async () => {
  expect(
    await render(
      '<Mark color={\'red" onmouseover="alert(1)\'} bg="teal">Unknown</Mark>'
    )
  ).toBe('<span>Unknown</span>');
});
