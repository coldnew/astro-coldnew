import { expect, test } from 'vitest';
import { noteImageUrl } from './page-context';

test('image previews resolve encoded and relative attachments without changing stored paths', () => {
  expect(noteImageUrl('', 'folder/page.mdx')).toBeNull();
  expect(noteImageUrl('%E5%9C%96%E7%89%87.png', 'folder/page.mdx')).toBe(
    '/api/workspace/assets?path=folder%2F%E5%9C%96%E7%89%87.png'
  );
  expect(noteImageUrl('../images/a.png#section', 'folder/page.mdx')).toBe(
    '/api/workspace/assets?path=images%2Fa.png'
  );
  expect(noteImageUrl('https://example.com/a.png', 'page.mdx')).toBe(
    'https://example.com/a.png'
  );
  for (const url of [
    '../secret.png',
    'javascript:alert(1)',
    '%invalid',
    'folder\\secret.png',
  ])
    expect(noteImageUrl(url, 'page.mdx')).toBeNull();
});
