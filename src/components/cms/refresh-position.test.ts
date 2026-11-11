import { expect, test } from 'vitest';
import { refreshedBlocks, refreshedOffset } from './refresh-position';

test('caret mapping follows unchanged lines through edits on both sides and CRLF', () => {
  const before = 'before\r\n目標 target\r\nafter\r\n';
  const after = 'added\r\nbefore changed\r\n目標 target\r\nafter changed\r\n';
  const offset = before.indexOf('target') + 3;
  expect(refreshedOffset(before, after, offset)).toBe(
    after.indexOf('target') + 3
  );
  expect(refreshedOffset('abc', 'abXYZc', 3)).toBe(6);
  expect(refreshedOffset('abc end', 'changed abc end', 5)).toBe(13);
  expect(refreshedOffset('remove\nkeep', 'keep', 3)).toBe(0);
  expect(refreshedOffset('', 'new', 0)).toBe(3);
  expect(refreshedOffset('old', '', 3)).toBe(0);
});

test('block mapping ignores generated IDs and retains repeated blocks around inserted content', () => {
  const block = (text: string, id: string) => ({
    type: 'Paragraph',
    value: [{ id, children: [{ text }] }],
  });
  const before = [block('same', '1'), block('target', '2'), block('same', '3')];
  const after = [
    block('inserted', 'a'),
    block('same', 'b'),
    block('target', 'c'),
    block('same', 'd'),
  ];
  expect([...refreshedBlocks(before, after)]).toEqual([
    [0, 1],
    [1, 2],
    [2, 3],
  ]);
  expect([
    ...refreshedBlocks([block('old', 'x')], [block('new', 'y')]),
  ]).toEqual([[0, 0]]);
});
