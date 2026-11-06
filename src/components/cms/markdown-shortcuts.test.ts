import { expect, it } from 'vitest';
import { blockShortcut, inlineShortcut } from './markdown-shortcuts';

it('detects closed inline markers at the caret', () => {
  expect(inlineShortcut('make **this bold**')).toEqual({
    mark: 'bold',
    start: 5,
    marker: 2,
    content: 'this bold',
  });
  expect(inlineShortcut('an *idea*')).toMatchObject({
    mark: 'italic',
    start: 3,
    content: 'idea',
  });
  expect(inlineShortcut('run `npm test`')).toMatchObject({
    mark: 'code',
    content: 'npm test',
  });
  expect(inlineShortcut('~~old~~')).toMatchObject({ mark: 'strike', start: 0 });
  expect(inlineShortcut('中文**重點**')).toMatchObject({
    mark: 'bold',
    start: 2,
    content: '重點',
  });
});

it('leaves ordinary text alone', () => {
  for (const text of [
    '2*3*4',
    '** not bold**',
    '**not bold **',
    'a * b *',
    'open **only',
    '```',
    '``',
    '****',
    'file*.md and *',
  ])
    expect(inlineShortcut(text), text).toBeNull();
  // Only the bold rule matches a doubled marker.
  expect(inlineShortcut('**bold**')?.mark).toBe('bold');
});

it('turns whole-line markers into blocks', () => {
  expect(blockShortcut('---')).toBe('Divider');
  expect(blockShortcut('***')).toBe('Divider');
  expect(blockShortcut('```')).toBe('Code');
  expect(blockShortcut('--- x')).toBeNull();
});
