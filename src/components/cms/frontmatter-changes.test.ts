import { expect, it } from 'vitest';
import { changedFrontmatter } from './frontmatter-changes';

it('sends only fields that differ from what was loaded', () => {
  const loaded = {
    title: 'A',
    date: '2017-05-11',
    tags: ['x'],
    category: 'C',
    order: 0,
  };
  expect(
    changedFrontmatter({ ...loaded, title: 'B', tags: ['x', 'y'] }, loaded)
  ).toEqual({ title: 'B', tags: ['x', 'y'] });
  expect(changedFrontmatter({ ...loaded }, loaded)).toEqual({});
  // Clearing is a change and is sent as null.
  expect(changedFrontmatter({ ...loaded, category: null }, loaded)).toEqual({
    category: null,
  });
});

it('sends everything for a page that has not been saved yet', () => {
  const next = { title: 'New', workspaceId: 'w' };
  expect(changedFrontmatter(next, null)).toBe(next);
});
