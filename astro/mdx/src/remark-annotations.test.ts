import { evaluate } from '@mdx-js/mdx';
import { createElement, Fragment } from 'react';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import rehypeSlug from 'rehype-slug';
import { describe, expect, it } from 'vitest';
import { ExportedAnnotations } from '../../../src/components/ExportedAnnotations';
import {
  createTextTarget,
  projectAnnotationText,
} from '../../../src/lib/annotation-projection.mjs';
import { projectPublicAnnotations } from '../../../src/lib/public-annotations.mjs';
import { annotationAnchorId, remarkAnnotations } from './remark-annotations';

async function render(body: string, quotes: string[]) {
  const projection = projectAnnotationText(body);
  const values = quotes.map((quote, i) => {
    const start = Array.from(
      projection.text.slice(0, projection.text.indexOf(quote))
    ).length;
    return {
      id: `中文-${i}`,
      text: `想法 ${i}`,
      export: true,
      target: createTextTarget(
        projection,
        start,
        start + Array.from(quote).length
      ),
    };
  });
  const entries = projectPublicAnnotations(values, body);
  const { default: Content } = await evaluate(body, {
    ...runtime,
    remarkPlugins: [[remarkAnnotations, { entries }]],
    rehypePlugins: [rehypeSlug],
  });
  return {
    html: renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(Content),
        createElement(ExportedAnnotations, { entries })
      )
    ),
    entries,
  };
}
describe('static annotation references', () => {
  it('does not change existing heading fragment URLs', async () => {
    const { html } = await render('## Stable heading\n\nBody', [
      'Stable heading',
    ]);
    expect(html).toContain('<h2 id="stable-heading">');
    expect(html).not.toContain('id="stable-heading1"');
  });
  it('renders linked markers and backlinks with no script or quote metadata', async () => {
    const { html, entries } = await render(
      '## 標題\n\n這是 **中文😀重點** 以及結尾。',
      ['中文😀重點']
    );
    const id = annotationAnchorId(entries[0].id);
    expect(html).toContain(`id="${id}-ref"`);
    expect(html).toContain(`href="#${id}"`);
    expect(html).toContain(`id="${id}"`);
    expect(html).toContain(`href="#${id}-ref"`);
    expect(html).not.toMatch(/<script|quoteHash|sourceHash|prefix|suffix/);
  });
  it('keeps overlapping references and formatting in the same leaf', async () => {
    const { html } = await render('one **abc def ghi** tail', [
      'abc def',
      'def ghi',
    ]);
    expect(html.match(/class="annotation-reference"/g)).toHaveLength(2);
    expect(html).toContain('<strong>abc def');
    expect(html).toContain(' ghi');
  });
  it('places references outside links and supports inline code', async () => {
    const { html } = await render(
      '[link label](https://example.com) and `code`.',
      ['link label', 'code']
    );
    expect(html).toMatch(/<a href="https:\/\/example.com">link label<\/a><sup/);
    expect(html).toContain('<code>code</code><sup');
  });
  it('fails closed when exported body disagrees and accepts old snapshots', async () => {
    await expect(
      evaluate('Changed', {
        ...runtime,
        remarkPlugins: [
          [
            remarkAnnotations,
            {
              entries: [
                {
                  id: 'x',
                  text: 'note',
                  anchor: { start: 0, end: 3, quoteHash: 'wrong' },
                },
              ],
            },
          ],
        ],
      })
    ).rejects.toThrow('匯出正文定位');
    const { default: Content } = await evaluate('Old snapshot.', {
      ...runtime,
      remarkPlugins: [
        [remarkAnnotations, { entries: [{ id: 'old', text: 'memo' }] }],
      ],
    });
    expect(renderToStaticMarkup(createElement(Content))).toBe(
      '<p>Old snapshot.</p>'
    );
  });
});
