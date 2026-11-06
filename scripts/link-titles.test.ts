import { expect, test } from 'vitest';
import { escapeLinkText, retitleLinks } from './link-titles.mjs';

test('renames plain links whose text is the old title', () => {
  const source =
    'See [Old title](page:p1), [custom words](page:p1), [Old title](page:p2)\n\n- item [Old title](page:p1)\n\n```md\n[Old title](page:p1)\n```\n';
  expect(retitleLinks(source, 'mdx', 'p1', 'Old title', 'New [draft]')).toBe(
    'See [New \\[draft\\]](page:p1), [custom words](page:p1), [Old title](page:p2)\n\n- item [New \\[draft\\]](page:p1)\n\n```md\n[Old title](page:p1)\n```\n'
  );
});

test('keeps formatted link text and leaves untouched sources alone', () => {
  expect(
    retitleLinks('[**Old**](page:p1)\n', 'mdx', 'p1', 'Old', 'New')
  ).toBeNull();
  expect(retitleLinks('no links\n', 'mdx', 'p1', 'Old', 'New')).toBeNull();
  expect(
    retitleLinks('[Old](page:p1)\n', 'mdx', 'p1', 'Old', 'Old')
  ).toBeNull();
  expect(
    retitleLinks('<Broken a={ [Old](page:p1)', 'mdx', 'p1', 'Old', 'N')
  ).toBeNull();
  expect(retitleLinks('[Old](page:p1)\n', 'md', 'p1', 'Old', 'New')).toBe(
    '[New](page:p1)\n'
  );
});

test('escapes link text', () => {
  expect(escapeLinkText('a [b] \\ c\nd')).toBe('a \\[b\\] \\\\ c d');
});
