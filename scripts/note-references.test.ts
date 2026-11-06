import { expect, test } from 'vitest';
import { noteReferences } from './note-references.mjs';

test('bare URLs turned into links by GFM do not break reference scanning', () => {
  const source =
    'See https://a.example/page and \\[x]\\(https\\://b.example). ![img](images/a.png)\n';
  const { references } = noteReferences(source, 'mdx', (value) =>
    value === 'images/a.png' ? 'moved/a.png' : value
  );
  expect(references).toContain('https://a.example/page');
  expect(references).toContain('images/a.png');
});

test('rewrites explicit link and image targets in place', () => {
  const source = '[doc](notes/a.mdx) and ![i](images/a.png)\n';
  const result = noteReferences(source, 'mdx', (value) =>
    value.startsWith('images/') ? value.replace('images/', 'assets/') : value
  );
  expect(result.markdown).toBe('[doc](notes/a.mdx) and ![i](assets/a.png)\n');
});
