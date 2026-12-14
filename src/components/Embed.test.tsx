import { renderToStaticMarkup } from 'react-dom/server';
import { expect, test } from 'vitest';
import { Embed } from './Embed';

test('embed source remains visible in static article HTML', () => {
  const html = renderToStaticMarkup(
    <Embed url="https://vimeo.com/76979871" title="示範影片" />
  );
  expect(html).toContain('href="https://vimeo.com/76979871"');
  expect(html).toContain('示範影片（來源）');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(
    renderToStaticMarkup(<Embed url="javascript:alert(1)" />)
  ).not.toContain('<a ');
});
