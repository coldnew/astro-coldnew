import { expect, test } from 'vitest';
import { parseKnowledge } from '../../lib/knowledge-syntax';
import {
  COMPONENTS,
  componentByName,
  componentProps,
  readComponent,
  writeComponent,
} from './component-registry';
import { loadMdx, saveMdx } from './mdx-adapter';

const node = (source: string) =>
  parseKnowledge(source, 'mdx').children[0] as never;
const toc = componentByName('TableOfContents');
if (!toc) throw new Error('TableOfContents is not registered');

test('registry names, blocks and elements are unique and props avoid adapter keys', () => {
  for (const key of ['name', 'block', 'element'] as const)
    expect(new Set(COMPONENTS.map((spec) => spec[key])).size).toBe(
      COMPONENTS.length
    );
  for (const spec of COMPONENTS) {
    for (const reserved of ['source', 'sourceProps', 'nodeType'])
      expect(spec.props).not.toHaveProperty(reserved);
    expect(readComponent(node(spec.snippet))?.spec).toBe(spec);
  }
});

test('only literal, known props are read; everything else stays source', () => {
  expect(
    readComponent(node('<TableOfContents title="大綱" depth="2" />'))
  ).toEqual({
    spec: toc,
    props: { title: '大綱', depth: '2' },
  });
  for (const source of [
    '<TableOfContents extra="x" />',
    '<TableOfContents depth={2} />',
    '<TableOfContents {...props} />',
    '<TableOfContents depth="two" />',
    '<TableOfContents title="a" title="b" />',
    '<TableOfContents>child</TableOfContents>',
    '<Unknown />',
  ])
    expect(readComponent(node(source)), source).toBeUndefined();
});

test('writing is canonical: schema order, defaults omitted, attributes escaped', () => {
  expect(writeComponent(toc, componentProps(toc, {}))).toBe(
    '<TableOfContents />'
  );
  expect(writeComponent(toc, { depth: '2', title: 'A "B" <C> & D' })).toBe(
    '<TableOfContents title="A &quot;B&quot; &lt;C> &amp; D" depth="2" />'
  );
  const written = writeComponent(toc, { title: 'A "B"\n<C>', depth: '4' });
  expect(readComponent(node(written))?.props).toEqual({
    title: 'A "B"\n<C>',
    depth: '4',
  });
});

test('the editor keeps untouched components byte-for-byte and rewrites edited ones', () => {
  const source =
    'Intro\n\n<TableOfContents   depth="3"/>\n\n## A\n\n<TableOfContents depth={x} />\n';
  const loaded = loadMdx(source);
  const blocks = Object.values(loaded.value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  expect(blocks.map((block) => block.type)).toEqual([
    'Paragraph',
    'KnowledgeTableOfContents',
    'HeadingTwo',
    'KnowledgeSource',
  ]);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
  (blocks[1].value[0] as { props: Record<string, unknown> }).props.depth = '2';
  expect(saveMdx(loaded.value, loaded.session)).toBe(
    'Intro\n\n<TableOfContents depth="2" />\n\n## A\n\n<TableOfContents depth={x} />\n'
  );
});

test('bookmark cards keep url first and omit empty fields', () => {
  const bookmark = componentByName('Bookmark');
  if (!bookmark) throw new Error('Bookmark is not registered');
  expect(
    writeComponent(
      bookmark,
      componentProps(bookmark, {
        image: '/blog/_bookmarks/a.webp',
        title: 'Example',
        url: 'https://example.com/',
        description: '',
      })
    )
  ).toBe(
    '<Bookmark url="https://example.com/" title="Example" image="/blog/_bookmarks/a.webp" />'
  );
  expect(
    readComponent(node('<Bookmark url="javascript:alert(1)" />'))
  ).toBeUndefined();
});

test('url props accept page-relative paths and http(s), not other schemes', () => {
  for (const src of [
    '中文筆記/報告.pdf',
    './a.mp3',
    '/blog/_x/a.pdf',
    'https://a.b/c.pdf',
  ])
    expect(readComponent(node(`<File src="${src}" />`))?.props.src).toBe(src);
  for (const src of [
    'javascript:alert(1)',
    'data:text/html,x',
    '//evil.com/a',
    ' x',
  ])
    expect(readComponent(node(`<File src="${src}" />`)), src).toBeUndefined();
});
