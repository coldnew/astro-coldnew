import { expect, test } from 'vitest';
import {
  highlightCode,
  indentCode,
  replaceCodeLanguage,
} from './code-highlight';

test('language edits preserve CRLF, fence style, title, metadata and body exactly', () => {
  const source = '~~~~cpp title="main.cpp" {1,3}\r\nint main() {}\r\n~~~~\r\n';
  expect(replaceCodeLanguage(source, 'javascript')).toBe(
    source.replace('cpp', 'javascript')
  );
  expect(replaceCodeLanguage('```\ntext\n```', 'text')).toBe(
    '```text\ntext\n```'
  );
  expect(() => replaceCodeLanguage(source, 'bad\nlanguage')).toThrow();
});
test('Tab and Shift+Tab indent selected lines without replacing selected code', () => {
  const value = 'one\ntwo\nthree';
  const indented = indentCode(value, 0, 8, false);
  expect(indented.value).toBe('  one\n  two\nthree');
  expect(
    indentCode(indented.value, indented.start, indented.end, true).value
  ).toBe(value);
  expect(indentCode('code', 2, 2, false)).toEqual({
    value: 'co  de',
    start: 4,
    end: 4,
  });
  expect(indentCode('  code', 2, 2, true)).toEqual({
    value: 'code',
    start: 0,
    end: 0,
  });
  expect(indentCode('  code', 0, 0, true)).toEqual({
    value: 'code',
    start: 0,
    end: 0,
  });
});
test('the corpus languages highlight and unknown grammars remain plain text', async () => {
  for (const [lang, code] of [
    ['cpp', 'int main() { return 1; }'],
    ['clojure', '(defn add [x] (+ x 1))'],
    ['emacs-lisp', '(setq value "text")'],
    ['javascript', 'const value = "text";'],
  ]) {
    const tokens = await highlightCode(code, lang);
    expect(
      tokens
        ?.flat()
        .map((token) => token.content)
        .join('')
    ).toBe(code);
    expect(
      new Set(tokens?.flat().map((token) => token.color)).size
    ).toBeGreaterThan(1);
  }
  expect(await highlightCode('anything <tag>', 'custom-language')).toBeNull();
});
