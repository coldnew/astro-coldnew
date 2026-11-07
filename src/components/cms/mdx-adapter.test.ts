import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import matter from 'gray-matter';
import { describe, expect, test } from 'vitest';
import {
  projectAnnotationText,
  resolveAnnotationTarget,
  targetFromEditorRange,
} from '../../lib/annotation-projection.mjs';
import {
  loadMdx,
  replaceCodeBody,
  saveMdx,
  serializeMdxWithSpans,
} from './mdx-adapter';

const mixed =
  'import X from "./x";\r\n\r\n## Heading\r\nText with **bold** and [page](page:abc).\r\n\r\n<X data={items.map(x => x)} />\r\n\r\n{/* keep comment */}\r\n\r\n```cpp title="main.cpp"\r\nint main() { return 0; }\r\n```\r\n';

test('excerpt boundary is compact metadata and survives unrelated paragraph editing exactly', () => {
  const source =
    'Intro\r\n\r\n{/*more*/}\r\n\r\nBody\r\n\r\n{/* unrelated comment */}\r\n';
  const loaded = loadMdx(source);
  const blocks = Object.values(loaded.value);
  const marker = blocks.find(
    (block) => (block.value[0] as any).props?.kind === 'excerpt'
  );
  expect((marker?.value[0] as any)?.props).toMatchObject({
    source: '{/*more*/}',
    label: '摘要分界',
    nodeType: 'void',
  });
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
  const paragraph = blocks.find((block) => block.type === 'Paragraph');
  if (!paragraph) throw new Error('Missing paragraph');
  (paragraph.value[0] as any).children[0].text = 'Edited intro';
  expect(saveMdx(loaded.value, loaded.session)).toContain(
    '{/*more*/}\r\n\r\nBody\r\n\r\n{/* unrelated comment */}'
  );
  expect(
    blocks.filter((block) => (block.value[0] as any).props?.kind === 'excerpt')
  ).toHaveLength(1);
});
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

test('details with a summary and paragraphs become an editable toggle', () => {
  const source =
    'Before\n\n<details>\n<summary>Title **bold**</summary>\n\nBody one\n\nBody [two](https://a.example)\n\n</details>\n';
  const { value, session } = loadMdx(source);
  const toggle = Object.values(value).find((b) => b.type === 'KnowledgeToggle');
  expect(toggle).toBeTruthy();
  expect(saveMdx(value, session)).toBe(source);
  const root = toggle?.value[0] as any;
  root.children[0].children = [
    { text: 'Renamed ' },
    { text: 'title', italic: true },
  ];
  expect(saveMdx(value, session)).toBe(
    'Before\n\n<details>\n<summary>Renamed *title*</summary>\n\nBody one\n\nBody [two](https://a.example)\n\n</details>\n'
  );
  const opened = loadMdx(
    '<details open>\n<summary>T</summary>\n\nB\n\n</details>\n'
  );
  const openToggle = Object.values(opened.value)[0] as any;
  expect(openToggle.value[0].props.open).toBe(true);
  openToggle.value[0].children[1].children = [{ text: 'C' }];
  expect(saveMdx(opened.value, opened.session)).toBe(
    '<details open>\n<summary>T</summary>\n\nC\n\n</details>\n'
  );
});

test('details with other content or attributes stay as MDX source', () => {
  for (const source of [
    '<details>\n<summary>T</summary>\n\n- list item\n\n</details>\n',
    '<details className="x">\n<summary>T</summary>\n\nB\n\n</details>\n',
    '<details>\n\nNo summary\n\n</details>\n',
  ]) {
    const { value, session } = loadMdx(source);
    expect(Object.values(value)[0].type).toBe('KnowledgeSource');
    expect(saveMdx(value, session)).toBe(source);
  }
});

test('columns of paragraphs become one editable block; edits print canonically', () => {
  const source =
    'Before\n\n<Columns>\n<Column>\n\nLeft **one**\n\nLeft two\n\n</Column>\n<Column>\n\nRight <Date value="2026-11-07" />\n\n</Column>\n</Columns>\n';
  const { value, session } = loadMdx(source);
  const block = Object.values(value).find(
    (b) => b.type === 'KnowledgeColumns'
  ) as any;
  expect(block).toBeTruthy();
  expect(saveMdx(value, session)).toBe(source);
  const [left, right] = block.value[0].children;
  expect(left.children).toHaveLength(2);
  left.children[1].children = [{ text: 'Changed' }];
  // An emptied line disappears; the mention survives.
  right.children.push({
    id: 'x',
    type: 'knowledge-paragraph',
    children: [{ text: '' }],
  });
  expect(saveMdx(value, session)).toBe(
    'Before\n\n<Columns>\n<Column>\n\nLeft **one**\n\nChanged\n\n</Column>\n<Column>\n\nRight <Date value="2026-11-07" />\n\n</Column>\n</Columns>\n'
  );
  const empty = loadMdx(
    '<Columns>\n<Column>\n\nA\n\n</Column>\n<Column>\n\n</Column>\n</Columns>\n'
  );
  const emptyBlock = Object.values(empty.value)[0] as any;
  expect(emptyBlock.type).toBe('KnowledgeColumns');
  expect(emptyBlock.value[0].children[1].children).toHaveLength(1);
  emptyBlock.value[0].children[0].children[0].children = [{ text: 'B' }];
  expect(saveMdx(empty.value, empty.session)).toBe(
    '<Columns>\n<Column>\n\nB\n\n</Column>\n<Column>\n\n</Column>\n</Columns>\n'
  );
});

test('columns with other content, attributes or counts stay as MDX source', () => {
  for (const source of [
    '<Columns>\n<Column>\n\n- list\n\n</Column>\n<Column>\n\nB\n\n</Column>\n</Columns>\n',
    '<Columns gap="2">\n<Column>\n\nA\n\n</Column>\n<Column>\n\nB\n\n</Column>\n</Columns>\n',
    '<Columns>\n<Column width="30%">\n\nA\n\n</Column>\n<Column>\n\nB\n\n</Column>\n</Columns>\n',
    '<Columns>\n<Column>\n\nOnly one\n\n</Column>\n</Columns>\n',
    '<Columns>\n<Column>\n\nA\n\n</Column>\n\nLoose\n\n</Columns>\n',
  ]) {
    const { value, session } = loadMdx(source);
    expect(Object.values(value)[0].type, source).toBe('KnowledgeSource');
    expect(saveMdx(value, session)).toBe(source);
  }
});

test('Markdown excerpt boundaries retain their original syntax as visual metadata', () => {
  const source = 'Intro\n\n<!-- MORE -->\n\nBody\n';
  const loaded = loadMdx(source, 'md');
  expect(
    Object.values(loaded.value).filter(
      (block) => (block.value[0] as any).props?.kind === 'excerpt'
    )
  ).toHaveLength(1);
  expect(saveMdx(loaded.value, loaded.session)).toBe(source);
});

test('annotation bridges use current source spans after edits and survive regenerated editor IDs', () => {
  const source =
    'Before.\n\nImportant **claim** remains.\n\n<Unknown preserve={value} />\n';
  const loaded = loadMdx(source);
  const blocks = Object.values(loaded.value);
  (blocks[0].value[0] as any).children[0].text =
    'A longer changed paragraph before the target.';
  const serialized = serializeMdxWithSpans(loaded.value, loaded.session);
  expect(serialized.markdown).toContain('<Unknown preserve={value} />');
  const paragraph = blocks[1];
  const span = serialized.spans.get(paragraph.id);
  if (!span) throw new Error('Missing source span');
  const projection = projectAnnotationText(serialized.markdown);
  const target = targetFromEditorRange(projection, {
    sourceStart: span.start,
    sourceEnd: span.end,
    text: 'Important claim remains.',
    start: 10,
    end: 15,
  });
  expect(target.quote.exact).toBe('claim');
  const reloaded = loadMdx(serialized.markdown);
  expect(Object.keys(reloaded.value)).not.toContain(paragraph.id);
  expect(
    resolveAnnotationTarget(
      projectAnnotationText(saveMdx(reloaded.value, reloaded.session)),
      target
    ).state
  ).toBe('linked');
});
