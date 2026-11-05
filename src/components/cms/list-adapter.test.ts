import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';

test('native lists preserve raw source and links on no-op, including nested tasks and ordered starts', () => {
  const source =
    'Before.\r\n\r\n* [Example](https://example.com "title")\r\n\r\n  3. Nested **bold**\r\n  4. More\r\n* [x] Done\r\n* [ ] Pending\r\n\r\nAfter.\r\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'Paragraph',
    'BulletedList',
    'NumberedList',
    'NumberedList',
    'TodoList',
    'TodoList',
    'Paragraph',
  ]);
  expect(saveMdx(value, session)).toBe(source);
  const link = (Object.values(value)[1].value[0] as any).children[0];
  expect(link.type).toBe('link');
  expect(link.props.url).toBe('https://example.com');
  (Object.values(value)[5].value[0] as any).props.checked = true;
  const result = saveMdx(value, session);
  expect(result).toContain('[x] Pending');
  expect(result).toContain('3. Nested **bold**');
  expect(result).toContain('[Example](https://example.com "title")');
  expect(result.startsWith('Before.\r\n\r\n')).toBe(true);
  expect(result.endsWith('\r\n\r\nAfter.\r\n')).toBe(true);
});
test('insertions, deletion, depth edits and list-to-paragraph conversion serialize without losing surrounding MDX', () => {
  const source = '<Custom keep="yes" />\n\n- First\n- Second\n\nTail.\n';
  const { value, session } = loadMdx(source);
  const items = Object.values(value);
  const second = items[2];
  second.meta.depth = 1;
  expect(saveMdx(value, session)).toMatch(/[-*] First\n {2}[-*] Second/);
  second.type = 'Paragraph';
  (second.value[0] as any).type = 'paragraph';
  second.meta.depth = 0;
  const result = saveMdx(value, session);
  expect(result).toMatch(/[-*] First\n\nSecond/);
  expect(result.startsWith('<Custom keep="yes" />')).toBe(true);
  delete value[items[1].id];
  expect(saveMdx(value, session)).toContain('Second');
});
test('reference links render as inline links and preserve definitions and local edits', () => {
  const source =
    '[read][docs] and **[docs][]**.\n\n- [docs]\n\n[docs]: https://example.com "Reference title"\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value)[0].type).toBe('Paragraph');
  expect(Object.values(value)[1].type).toBe('BulletedList');
  expect(saveMdx(value, session)).toBe(source);
  const root = Object.values(value)[0].value[0] as any;
  root.children[0].children[0].text = 'Changed';
  const result = saveMdx(value, session);
  expect(result).toContain('[Changed][docs]');
  expect(result).toContain('[docs]: https://example.com "Reference title"');
  root.children[0].props.url = 'https://changed.example';
  expect(saveMdx(value, session)).toContain(
    '[Changed](https://changed.example "Reference title")'
  );
});
test('complex lists retain exact source instead of dropping code, images or component children', () => {
  const source = '- First\n\n  ```js\n  x()\n  ```\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value)[0].type).toBe('KnowledgeSource');
  expect(saveMdx(value, session)).toBe(source);
});

test('loose multi-paragraph lists remain native and retain paragraph boundaries after edits', () => {
  const source =
    '- Intro [link](https://example.com)\n\n  More **detail**.\n\n- Next\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'BulletedList',
    'BulletedList',
  ]);
  expect(saveMdx(value, session)).toBe(source);
  (Object.values(value)[1].value[0] as any).children[0].text = 'Changed';
  const result = saveMdx(value, session);
  expect(result).toContain('More **detail**.');
  expect(result).toContain('[link](https://example.com)');
  const reloaded = loadMdx(result);
  expect(Object.values(reloaded.value).map((block) => block.type)).toEqual([
    'BulletedList',
    'BulletedList',
  ]);
});
test('converting the first list item retains the separator before it', () => {
  const source = '<div>Keep</div>\n\n- First\n- Second\n';
  const { value, session } = loadMdx(source);
  const first = Object.values(value)[1];
  first.type = 'Paragraph';
  (first.value[0] as any).type = 'paragraph';
  expect(saveMdx(value, session)).toContain('<div>Keep</div>\n\nFirst\n\n');
});

test('empty items created by native Enter remain lists after reload', () => {
  const source = '- Text\n-\n';
  const { value, session } = loadMdx(source);
  expect(Object.values(value).map((block) => block.type)).toEqual([
    'BulletedList',
    'BulletedList',
  ]);
  expect(saveMdx(value, session)).toBe(source);
});
