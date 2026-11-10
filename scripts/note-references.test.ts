import { expect, test } from 'vitest';
import { localReference, noteReferences } from './note-references.mjs';

test('bare URLs turned into links by GFM do not break reference scanning', () => {
  const source =
    'See https://a.example/page and \\[x]\\(https\\://b.example). ![img](images/a.png)\n';
  const { references } = noteReferences(source, 'mdx', (value) =>
    value === 'images/a.png' ? 'moved/a.png' : value
  );
  expect(references).toContain('https://a.example/page');
  expect(references).toContain('images/a.png');
});

test('component media attributes and photo lists rewrite in place without touching expressions', () => {
  const source = `<Twitter video='media/a.mp4' image="media/b.png" photos="media/c.png  media/d.png" dynamic={items.map(x => x)} />\n`;
  const result = noteReferences(source, 'mdx', (url) =>
    url.replace('media/', '/blog/assets/')
  );
  expect(result.references).toEqual([
    'media/a.mp4',
    'media/b.png',
    'media/c.png',
    'media/d.png',
  ]);
  expect(result.markdown).toBe(
    `<Twitter video='/blog/assets/a.mp4' image="/blog/assets/b.png" photos="/blog/assets/c.png  /blog/assets/d.png" dynamic={items.map(x => x)} />\n`
  );
});

test('local references preserve the complete query and fragment suffix', () => {
  expect(
    localReference('images/a.png?size=2#detail', 'personal/note.mdx')
  ).toEqual({ target: 'personal/images/a.png', suffix: '?size=2#detail' });
});

test('rewrites explicit link and image targets in place', () => {
  const source = '[doc](notes/a.mdx) and ![i](images/a.png)\n';
  const result = noteReferences(source, 'mdx', (value) =>
    value.startsWith('images/') ? value.replace('images/', 'assets/') : value
  );
  expect(result.markdown).toBe('[doc](notes/a.mdx) and ![i](assets/a.png)\n');
});
