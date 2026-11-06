import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { describe, expect, test } from 'vitest';
import { loadMdx, replaceCodeBody, saveMdx } from './mdx-adapter';

const mixed =
  'import X from "./x";\r\n\r\n## Heading\r\nText with **bold** and [page](page:abc).\r\n\r\n<X data={items.map(x => x)} />\r\n\r\n{/* keep comment */}\r\n\r\n```cpp title="main.cpp"\r\nint main() { return 0; }\r\n```\r\n';
test('no-op and local edits preserve source, code meta and CRLF outside edited block', () => {
  const { value, session } = loadMdx(mixed);
  expect(saveMdx(value, session)).toBe(mixed);
  const paragraph = Object.values(value).find(
    (block) => block.type === 'Paragraph'
  );
  expect(paragraph).toBeDefined();
  if (!paragraph) throw new Error('Missing paragraph');
  (paragraph.value[0] as any).children[0].text = 'Changed ';
  const result = saveMdx(value, session);
  expect(result).toContain(
    '<X data={items.map(x => x)} />\r\n\r\n{/* keep comment */}'
  );
  expect(result).toContain(
    '```cpp title="main.cpp"\r\nint main() { return 0; }\r\n```'
  );
  expect(result).toContain('[page](page:abc)');
});
test('code braces are code, unknown props and dynamic components stay local source', () => {
  const { value } = loadMdx(
    '```js\nconst x = {};\n```\n\n<Callout extra="keep">Text</Callout>\n\n<Callout type={kind}>Text</Callout>'
  );
  expect(
    Object.values(value).map((block) => (block.value[0] as any).props.kind)
  ).toEqual(['code', 'raw', 'raw']);
});
test.each([
  '> [!WARNING] Notice\n> Keep **bold** text.\n',
  '<Callout type="warn" title="Notice">\n\nKeep **bold** text.\n\n</Callout>\n',
])('callout preserves its syntax and allows rich body and props edits: %s', (source) => {
  const { value, session } = loadMdx(source);
  const root = Object.values(value)[0].value[0] as any;
  expect(saveMdx(value, session)).toBe(source);
  root.props.title = 'Changed "title"';
  root.children[0].children[0].text = 'Updated ';
  const result = saveMdx(value, session);
  expect(result).toContain('Updated **bold** text.');
  expect(
    result.startsWith(source.startsWith('>') ? '> [!WARNING]' : '<Callout')
  ).toBe(true);
  expect(() => loadMdx(result)).not.toThrow();
});
test('invalid raw edits fail rather than returning an empty or stale document', () => {
  const { value, session } = loadMdx('<Unknown />\n');
  (Object.values(value)[0].value[0] as any).props.source = '<Broken';
  expect(() => saveMdx(value, session)).toThrow();
});
test('reorder, duplicate and delete preserve unknown source', () => {
  const { value, session } = loadMdx('Before\n\n<Unknown x={1} />\n\nAfter\n');
  const blocks = Object.values(value);
  blocks[1].meta.order = -1;
  expect(saveMdx(value, session)).toContain('<Unknown x={1} />');
  const copy = structuredClone(blocks[1]);
  copy.id = 'copy';
  copy.meta.order = 4;
  value.copy = copy;
  expect(saveMdx(value, session).match(/<Unknown x=\{1\} \/>/g)).toHaveLength(
    2
  );
  delete value[blocks[1].id];
  expect(saveMdx(value, session).match(/<Unknown x=\{1\} \/>/g)).toHaveLength(
    1
  );
});
function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const file = path.join(dir, entry.name);
    return entry.isDirectory()
      ? files(file)
      : /\.mdx$/.test(file)
        ? [file]
        : [];
  });
}
describe('existing corpus remains byte-for-byte unchanged', () => {
  for (const file of files('src/content/blog'))
    test(file, () => {
      const source = matter(readFileSync(file, 'utf8')).content;
      const { value, session } = loadMdx(source);
      expect(saveMdx(value, session)).toBe(source);
    });
});

test('edited code body preserves metadata and grows colliding fences', () => {
  const result = replaceCodeBody(
    '```cpp title="main.cpp"\nold\n```',
    'int main() { return 0; }\n```'
  );
  expect(result).toBe(
    '````cpp title="main.cpp"\nint main() { return 0; }\n```\n````'
  );
  expect(loadMdx(result).value).toBeDefined();
});
test('hard line breaks survive paragraph edits', () => {
  const { value, session } = loadMdx('First  \nSecond\n');
  (Object.values(value)[0].value[0] as any).children[0].text = 'Changed';
  expect(saveMdx(value, session)).toMatch(/Changed(?:\\| {2})\nSecond/);
});

test('legacy Markdown comments and literal braces are preserved without MDX validation', () => {
  const source = '<!-- keep -->\n\nLiteral { brace.\n';
  const { value, session } = loadMdx(source, 'md');
  expect(saveMdx(value, session)).toBe(source);
});

test('Slate empty inline boundaries and adjacent text normalization do not rewrite MDX', () => {
  const source = '[link](https://example.com "title")\n';
  const { value, session } = loadMdx(source);
  const root = Object.values(value)[0].value[0] as any;
  const link = root.children[0];
  link.children = [{ text: 'li' }, { text: 'nk' }];
  root.children = [{ text: '' }, link, { text: '' }];
  expect(saveMdx(value, session)).toBe(source);
});

test('reordered blocks never start the document with blank lines', () => {
  const { value, session } = loadMdx('First block\n\nSecond block\n');
  const [first, second] = Object.values(value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const swapped = {
    [first.id]: { ...first, meta: { ...first.meta, order: 1 } },
    [second.id]: { ...second, meta: { ...second.meta, order: 0 } },
  };
  expect(saveMdx(swapped, session)).toBe('Second block\n\nFirst block\n');
  expect(saveMdx(value, session)).toBe('First block\n\nSecond block\n');
});
