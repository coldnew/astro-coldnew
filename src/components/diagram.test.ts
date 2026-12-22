import { evaluate } from '@mdx-js/mdx';
import { createElement } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import mdxComponents from '../mdx-components';
import { loadMdx, saveMdx } from './cms/mdx-adapter';

const folder = 'nxnative-研究-如何將-nintendo-switch-遊戲變成原生-ios-遊戲';
const line = `<Diagram src="${folder}/fusee-gelee-switch.html" image="${folder}/fusee-gelee-switch.light.png" darkImage="${folder}/fusee-gelee-switch.dark.png" alt="Switch Fusée Gelée 流程圖" />`;

test('a diagram is a real editor block and its MDX is saved back unchanged', () => {
  const source = `前文\n\n${line}\n\n<Diagram src={page.src} image="x.png" />\n`;
  const loaded = loadMdx(source);
  expect(Object.values(loaded.value).map((block) => block.type)).toEqual([
    'Paragraph',
    'KnowledgeDiagram',
    'KnowledgeSource',
  ]);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
});

test('the shared component renders a picture link with light and dark images and no scripts', async () => {
  const { default: Content } = await evaluate(
    '<Diagram src="d/flow.html" image="d/light.png" darkImage="d/dark.png" alt="A &lt;b&gt; flow" caption="圖說" />',
    { ...runtime }
  );
  const html = renderToStaticMarkup(
    createElement(Content, { components: mdxComponents })
  );
  expect(html).toContain('<figure class="note-diagram">');
  expect(html).toContain('href="d/flow.html" data-diagram=""');
  expect(html).toContain('class="note-diagram-light" src="d/light.png"');
  expect(html).toContain('class="note-diagram-dark" src="d/dark.png"');
  expect(html).toContain('alt="A &lt;b&gt; flow"');
  expect(html).toContain('<figcaption>圖說</figcaption>');
  expect(html).not.toContain('<script');
  expect(html).not.toContain('<iframe');
});

test('a diagram preview can be resized and aligned like an image', async () => {
  const sized =
    '<Diagram src="d/flow.html" image="d/light.png" width="60" align="left" />\n';
  const loaded = loadMdx(sized);
  expect(Object.values(loaded.value).map((block) => block.type)).toEqual([
    'KnowledgeDiagram',
  ]);
  expect(saveMdx(loaded.value, loaded.session)).toBe(sized);

  const render = async (source: string) => {
    const { default: Content } = await evaluate(source, { ...runtime });
    return renderToStaticMarkup(
      createElement(Content, { components: mdxComponents })
    );
  };
  expect(await render(sized)).toContain(
    'style="width:60%;margin-left:0;margin-right:auto"'
  );
  expect(
    await render('<Diagram src="d/f.html" image="d/l.png" width="50" />')
  ).toContain('style="width:50%;margin-left:auto;margin-right:auto"');
  for (const width of ['', '5', '100', 'big'])
    expect(
      await render(
        `<Diagram src="d/f.html" image="d/l.png" width="${width}" />`
      )
    ).toContain('<figure class="note-diagram">');
});
