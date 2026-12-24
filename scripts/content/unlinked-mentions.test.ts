import { expect, test } from 'vitest';
import { findTitleMentions, linkMention } from './unlinked-mentions.mjs';

test('only plain text occurrences count', () => {
  const source = [
    '我在學 Rust 和 rust 語言，Rusty 不算。',
    '',
    '已連結 [Rust](page:abc) 不算，`Rust` 程式碼不算。',
    '',
    '```rust',
    'Rust in code',
    '```',
    '',
    '<Callout title="Rust">x</Callout>',
    '',
    '跳脫 Ru\\st 不算。',
  ].join('\n');
  expect(
    findTitleMentions(source, 'Rust').map((m) => [m.offset, m.text])
  ).toEqual([
    [4, 'Rust'],
    [11, 'rust'],
  ]);
});

test('CJK titles match inside sentences; short titles never match', () => {
  expect(findTitleMentions('昨天讀了牛肉湯筆記', '牛肉湯')).toEqual([
    { offset: 4, text: '牛肉湯' },
  ]);
  expect(findTitleMentions('a b c', 'a')).toEqual([]);
  expect(findTitleMentions('<Broken', 'Broken')).toEqual([]);
});

test('linking rewrites exactly that occurrence and refuses stale offsets', () => {
  const source = 'Rust and Rust.\n';
  expect(linkMention(source, 9, 'Rust', 'p1')).toBe(
    'Rust and [Rust](page:p1).\n'
  );
  expect(() => linkMention(source, 3, 'Rust', 'p1')).toThrow(/已變更/);
  expect(() => linkMention('Go and Go.\n', 0, 'Rust', 'p1')).toThrow(/已變更/);
});
