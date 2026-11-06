import { expect, it } from 'vitest';
import { normalizePasted, pasteKind } from './paste-markdown';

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
    expect(pasteKind(text, true), text).toBe('blocks');
});

it('splits plain multi-line text only when there is no rich HTML', () => {
  expect(pasteKind('First paragraph\n\nSecond paragraph', false)).toBe(
    'blocks'
  );
  expect(pasteKind('First paragraph\n\nSecond paragraph', true)).toBeNull();
});

it('formats a single line with inline Markdown in place', () => {
  expect(pasteKind('some **bold** text', false)).toBe('inline');
  expect(pasteKind('run `npm test` now', true)).toBe('inline');
  expect(pasteKind('[docs](https://a.example)', false)).toBe('inline');
  expect(pasteKind('plain words only', false)).toBeNull();
  expect(pasteKind('2*3*4 is math', false)).toBeNull();
  expect(pasteKind('   ', false)).toBeNull();
});

it('normalizes line endings and outer blank lines', () => {
  expect(normalizePasted('\r\n\r\n# T\r\nx\r\n\r\n')).toBe('# T\nx');
});
