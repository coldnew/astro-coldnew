import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { remarkMath } from './remark-math';

const render = async (source: string) => {
  const { default: Content } = await evaluate(source, {
    ...runtime,
    remarkPlugins: [remarkMath],
  } as never);
  return renderToStaticMarkup(createElement(Content));
};

test('```math and $$…$$ become MathML; a single $ stays text', async () => {
  const html = await render(
    'Energy $$E = mc^2$$ costs NT $5883 + $297 = NT $6180.\n\n```math\n\\frac{a}{b}\n```\n'
  );
  expect(html).toContain('<span class="math-inline"><span class="katex"><math');
  expect(html).toContain('<mi>E</mi>');
  expect(html).toContain('NT $5883 + $297 = NT $6180.');
  expect(html).toContain('<div class="math-display"><span class="katex"><math');
  expect(html).not.toContain('<pre');
  expect(html).toContain('display="block"');
  expect(html).toContain('<mfrac>');
  expect(html).not.toContain('katex-html');
});

test('other code blocks and $$ inside code are untouched; bad TeX does not throw', async () => {
  const html = await render(
    '`$$x$$` and\n\n```sh\necho $$HOME$$\n```\n\nBad $$\\frac\\{$$ here, escaped $$\\frac\\{a\\}\\{b\\}$$ too.\n'
  );
  expect(html).toContain('<code>$$x$$</code>');
  expect(html).toContain('echo $$HOME$$');
  expect(html).toContain('math-inline');
  // Braces escaped for MDX (as the editor writes them) reach TeX intact.
  expect(html).toContain('<mfrac><mi>a</mi><mi>b</mi></mfrac>');
});
