import { expect, test } from 'vitest';
import { documentHeadings } from './DocumentOutline';

test('outline uses MDX headings, preserves levels and offsets, ignores code and handles duplicates', () => {
  const source =
    '# **Main**\n\n## [Section](https://example.com)\n\n```md\n# Not heading\n```\n\n### Section\n\n## Section\n';
  const headings = documentHeadings(source);
  expect(headings.map(({ depth, label }) => [depth, label])).toEqual([
    [1, 'Main'],
    [2, 'Section'],
    [3, 'Section'],
    [2, 'Section'],
  ]);
  expect(headings[2].offset).toBe(source.indexOf('### Section'));
  expect(new Set(headings.map((heading) => heading.id)).size).toBe(4);
});
test('temporary invalid MDX retains a useful source outline', () => {
  expect(
    documentHeadings('## Valid\n\n<Broken\n').map((heading) => heading.label)
  ).toEqual(['Valid']);
});
