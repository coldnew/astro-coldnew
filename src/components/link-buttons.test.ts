import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from './cms/mdx-adapter';
import { LinkButtons } from './LinkButtons';

test('paired resource links render safely and survive editor round trips', () => {
  const source =
    '<LinkButtons leftLabel="投影片線上看" leftHref="https://example.com/slides" rightLabel="原始碼" rightHref="https://github.com/coldnew/COSCUP2013_org-mode" />\n';
  const loaded = loadMdx(source);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
  expect(Object.values(loaded.value)[0].type).toBe('KnowledgeLinkButtons');
  const html = renderToStaticMarkup(
    createElement(LinkButtons, {
      leftHref: 'https://example.com',
      leftLabel: 'Slides',
      rightHref: 'javascript:alert(1)',
      rightLabel: 'Bad',
    })
  );
  expect(html).toContain('Slides');
  expect(html).not.toContain('javascript:');
  expect(html).not.toContain('Bad');
  expect(html).toContain('noopener noreferrer');
});
