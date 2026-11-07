import { codeToHtml } from 'shiki';
import { expect, test } from 'vitest';
import { codeTransformer } from './code-decoration';
import { highlightCode } from './code-highlighter';

const code =
  '  [I] media-fonts/font-adobe-100dpi\nAvailable versions:  1.0.3-r1 {X nls}\nInstalled versions:  1.0.3-r1(09時47分42秒 西元2020年02月08日)(X nls)\nDescription: version 123 <script>TODO: [text]</script>\nUnknown: unchanged';
test('eix tokens preserve exact text, use semantic colors and skip code annotations/brackets', async () => {
  const tokens = await highlightCode(code, 'eix');
  expect(
    tokens?.map((line) => line.map((t) => t.content).join('')).join('\n')
  ).toBe(code);
  const kinds = tokens
    ?.flat()
    .flatMap((t) => t.htmlAttrs?.['data-code-kind'] ?? []);
  expect(kinds).toContain('eix-package');
  expect(kinds).toContain('eix-version');
  expect(kinds).toContain('eix-date');
  expect(kinds).toContain('eix-flags');
  expect(
    kinds?.some((k) => k.startsWith('bracket') || k === 'annotation')
  ).toBe(false);
  expect(
    (await highlightCode('Description: 123 {plain}', 'eix'))
      ?.flat()
      .filter((t) => t.htmlAttrs?.['data-code-kind'])
      .map((t) => t.content)
      .join('')
  ).toBe('Description:');
});
test('static eix colors include both themes and escape arbitrary text', async () => {
  const html = await codeToHtml(code, {
    lang: 'text',
    themes: { light: 'github-light', dark: 'github-dark' },
    defaultColor: false,
    transformers: [codeTransformer('eix')],
  });
  expect(html).toContain('--shiki-light:#116329');
  expect(html).toContain('--shiki-dark:#aaffaa');
  expect(html).not.toContain('<script>');
  expect(html).toMatch(/(?:&lt;|&#x3C;)script/);
});
