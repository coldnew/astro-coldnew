import { expect, it } from 'vitest';
import { keepLineBreaks, normalizePasted, pasteKind } from './paste-markdown';

it('treats Markdown structure as blocks, even with clipboard HTML', () => {
  for (const text of [
    '## Heading\n\nBody',
    '- one\n- two',
    '1. first',
    '> quoted',
    '```js\nx\n```',
    '- [ ] task',
    '| a | b |\n| - | - |',
    '---',
  ])
    expect(pasteKind(text, '<p>x</p>'), text).toBe('blocks');
});

it('multi-line text keeps structured HTML, but not HTML that would lose its lines', () => {
  const text = 'First line\nSecond line';
  expect(pasteKind(text, '')).toBe('blocks');
  // A web page or the editor's own copy: its HTML import is faithful.
  expect(pasteKind(text, '<p>First line</p><p>Second line</p>')).toBeNull();
  expect(
    pasteKind(text, '<div id="yoopta-clipboard" data-yoopta-json="{}"></div>')
  ).toBeNull();
  // Code editors, terminals and chat apps: lines as <br>, <div> or pre text.
  for (const html of [
    'First line<br>Second line',
    '<p>First line<br>Second line</p>',
    '<div>First line</div><div>Second line</div>',
    '<div><span style="white-space: pre;">First line\nSecond line</span></div>',
    '<meta charset="utf-8"><span style="color: red">First line\nSecond line</span>',
  ])
    expect(pasteKind(text, html), html).toBe('blocks');
});

it('formats a single line with inline Markdown in place', () => {
  expect(pasteKind('some **bold** text', '')).toBe('inline');
  expect(pasteKind('run `npm test` now', '<span>x</span>')).toBe('inline');
  expect(pasteKind('[docs](https://a.example)', '')).toBe('inline');
  expect(pasteKind('plain words only', '')).toBeNull();
  expect(pasteKind('2*3*4 is math', '')).toBeNull();
  expect(pasteKind('   ', '')).toBeNull();
});

it('normalizes line endings and outer blank lines', () => {
  expect(normalizePasted('\r\n\r\n# T\r\nx\r\n\r\n')).toBe('# T\nx');
});

it('keeps single newlines as hard breaks, leaving block syntax alone', () => {
  expect(keepLineBreaks('one\ntwo\n\nthree\nfour')).toBe(
    'one\\\ntwo\n\nthree\\\nfour'
  );
  expect(keepLineBreaks('- a\n- b\n1. c\n2. d')).toBe('- a\n- b\n1. c\n2. d');
  expect(keepLineBreaks('- item\n  more')).toBe('- item\\\n  more');
  expect(keepLineBreaks('> a\n> b\nc')).toBe('> a\\\n> b\\\nc');
  expect(keepLineBreaks('text\n> quote')).toBe('text\n> quote');
  expect(keepLineBreaks('## Title\nbody\nnext')).toBe('## Title\nbody\\\nnext');
  expect(keepLineBreaks('| a |\n| - |\n| b |')).toBe('| a |\n| - |\n| b |');
  expect(keepLineBreaks('```\nx\ny\n```\nafter\nend')).toBe(
    '```\nx\ny\n```\nafter\\\nend'
  );
  expect(keepLineBreaks('ends\\\nnext')).toBe('ends\\\nnext');
  expect(keepLineBreaks('two spaces  \nnext')).toBe('two spaces  \nnext');
});
