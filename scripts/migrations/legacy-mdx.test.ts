import { expect, test } from 'vitest';
import { parseKnowledge } from '../../src/lib/knowledge-syntax';
import { normalizeLegacyMdx, terminalText } from './legacy-mdx';

test('image pairs use current components, while code and inline literals remain exact', () => {
  const code =
    '```html\n<div className="row">$ {value}\\* <password></div>\n```';
  const source = `<div className="row "><div className="col-md-6">\n\n**Left**\n\n![Left](a.png)\n\n</div><div className="col-md-6">\n\n**Right**\n\n![Right](b.png)\n\n</div></div>\n\n${code}\n\n\`<e {value}\``;
  const result = normalizeLegacyMdx(source);
  expect(result.imageGrids).toBe(1);
  expect(result.markdown).toContain('<ImageGrid columns="2">');
  expect(result.markdown).toContain('title="Left"');
  expect(result.markdown).toContain(code);
  expect(result.markdown).toContain('`<e {value}`');
  parseKnowledge(result.markdown);
});

test('mixed layout removal never removes tags from fenced code', () => {
  const code = '```html\n<div>keep</div>\n```';
  const source = `<div className="row"><div className="col-md-6">\n\n${code}\n\n</div><div className="col-md-6">\n\nRead this\n\n</div></div>`;
  const result = normalizeLegacyMdx(source).markdown;
  expect(result).toContain(code);
  expect(result).toContain('Read this');
  expect(result).not.toContain('col-md');
});

test('legacy alerts, hidden answers, local videos and HTML terminal output become readable MDX', () => {
  const source =
    '<div className="alert alert-warning">\nKeep **warning**. </div>\n\n<div id="p001" style="display:none">\n\nAnswer\n\n</div>\n\n<video controls>\n<source src="demo.mp4" type="video/mp4">\n</video>\n\n<pre><b>wrong generated text</b></pre>\n\n{/*more*/}\n\nUse <e and <password> or {VALUE}.';
  const result = normalizeLegacyMdx(source, [
    'exact original terminal {VALUE}\n',
  ]).markdown;
  expect(result).toContain('> [!WARNING]');
  expect(result).toContain('<summary>查看 001 解答</summary>');
  expect(result).toContain('<source src="demo.mp4" type="video/mp4" />');
  expect(result).toContain('exact original terminal {VALUE}');
  expect(result).not.toContain('wrong generated text');
  expect(result).toContain('{/* more */}');
  expect(terminalText('<pre>a &lt; b\n<strong>bold</strong></pre>')).toBe(
    'a < b\nbold'
  );
  parseKnowledge(result);
});
