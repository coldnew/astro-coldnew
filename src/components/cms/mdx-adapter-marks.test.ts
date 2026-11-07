import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';

const blocks = (source: string) => {
  const loaded = loadMdx(source);
  const list = Object.values(loaded.value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  return { ...loaded, list };
};
const leaves = (block: { value: unknown[] }) =>
  (block.value[0] as { children: Record<string, unknown>[] }).children;

test('underline and colors load as marks and round-trip exactly', () => {
  const source =
    '一般 <u>底線</u>、<Mark color="red">紅字 **粗體**</Mark> 與 <Mark bg="yellow">黃底</Mark>，<Mark color="blue" bg="gray">兩者</Mark>。\n';
  const { value, session, list } = blocks(source);
  expect(list[0].type).toBe('Paragraph');
  expect(leaves(list[0])).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ text: '底線', underline: true }),
      expect.objectContaining({ text: '粗體', bold: true, color: 'red' }),
      expect.objectContaining({ text: '黃底', bg: 'yellow' }),
      expect.objectContaining({ text: '兩者', color: 'blue', bg: 'gray' }),
    ])
  );
  expect(saveMdx(value, session)).toBe(source);
});

test('marks added in the editor are written as <u> and <Mark>', () => {
  const { value, session, list } = blocks('第一段\n\n第二段\n');
  const [first] = leaves(list[0]);
  first.text = '改過';
  first.underline = true;
  first.color = 'green';
  first.bold = true;
  expect(saveMdx(value, session)).toBe(
    '<Mark color="green"><u>**改過**</u></Mark>\n\n第二段\n'
  );
  first.color = 'not-a-color';
  first.underline = false;
  expect(saveMdx(value, session)).toBe('**改過**\n\n第二段\n');
});

test('unknown colors, attributes and elements stay source', () => {
  for (const source of [
    '<Mark color="teal">x</Mark>\n',
    '<Mark color="red" extra="1">x</Mark>\n',
    '<Mark>x</Mark>\n',
    '<u class="x">x</u>\n',
    '<Mark color={c}>x</Mark>\n',
  ]) {
    const { value, session, list } = blocks(source);
    expect(list[0].type, source).toBe('KnowledgeSource');
    expect(saveMdx(value, session)).toBe(source);
  }
});

test('date mentions are inline chips and round-trip, even alone on a line', () => {
  const source =
    '會議 <Date value="2026-11-09" />，帶筆電。\n\n<Date value="2026-11-10" />\n\n- [ ] 寄信 <Date value="2026-11-11" />\n';
  const { value, session, list } = blocks(source);
  expect(list.map((block) => block.type)).toEqual([
    'Paragraph',
    'Paragraph',
    'TodoList',
  ]);
  const chip = (block: { value: unknown[] }) =>
    leaves(block).find((node) => node.type === 'date-mention');
  expect(chip(list[0])).toMatchObject({ props: { value: '2026-11-09' } });
  expect(chip(list[1])).toMatchObject({ props: { value: '2026-11-10' } });
  expect(saveMdx(value, session)).toBe(source);
  // Editing the text around a date keeps the date.
  leaves(list[0])[0].text = '改期 ';
  expect(saveMdx(value, session)).toContain(
    '改期 <Date value="2026-11-09" />，帶筆電。'
  );
});

test('invalid dates and extra props stay source', () => {
  for (const source of [
    '<Date value="2026-02-30" />\n',
    '會議 <Date value="明天" />\n',
    '<Date value="2026-11-09" format="long" />\n',
    '<Date value={day} />\n',
  ]) {
    const { list } = blocks(source);
    expect(list[0].type, source).toBe('KnowledgeSource');
  }
});

test('a space typed after a date or link at the end of a line is not written', () => {
  const { value, session, list } = blocks('A\n\nB\n');
  const paragraph = list[1].value[0] as { children: unknown[] };
  paragraph.children = [
    { text: 'See ' },
    {
      id: 'd',
      type: 'date-mention',
      props: { value: '2026-11-09', nodeType: 'inlineVoid' },
      children: [{ text: '' }],
    },
    { text: ' ' },
  ];
  expect(saveMdx(value, session)).toBe(
    'A\n\nSee <Date value="2026-11-09" />\n'
  );
  paragraph.children = [{ text: 'Trailing   ' }];
  expect(saveMdx(value, session)).toBe('A\n\nTrailing\n');
});

test('an edited list keeps its bullet marker; new lists use -', () => {
  for (const marker of ['-', '*', '+']) {
    const { value, session, list } = blocks(`${marker} one\n${marker} two\n`);
    leaves(list[0])[0].text = 'uno';
    expect(saveMdx(value, session)).toBe(`${marker} uno\n${marker} two\n`);
  }
});

test('footnote references and one-paragraph definitions are visual and round-trip', () => {
  const source =
    'Claim[^1] and another[^note].\n\n[^1]: First **source**.\n\n[^note]: Named note.\n';
  const { value, session, list } = blocks(source);
  expect(list.map((block) => block.type)).toEqual([
    'Paragraph',
    'KnowledgeFootnote',
    'KnowledgeFootnote',
  ]);
  expect(
    leaves(list[0]).filter((node) => node.type === 'footnote-ref')
  ).toHaveLength(2);
  expect(saveMdx(value, session)).toBe(source);
  leaves(list[1])[0].text = 'Edited ';
  expect(saveMdx(value, session)).toContain('[^1]: Edited **source**.');
  leaves(list[0])[0].text = 'Changed';
  expect(saveMdx(value, session)).toContain('Changed[^1] and another[^note].');
});

test('multi-paragraph footnotes stay source', () => {
  const source = 'A[^1]\n\n[^1]: One.\n\n    Two.\n';
  const { value, session, list } = blocks(source);
  expect(list[1].type).toBe('KnowledgeSource');
  expect(saveMdx(value, session)).toBe(source);
});

test('template placeholders are chips that round-trip', () => {
  const source =
    '# 會議 <TemplateValue name="date" />\n\n<TemplateValue name="time" />\n\n<TemplateValue name="bad" />\n';
  const { value, session, list } = blocks(source);
  expect(list.map((block) => block.type)).toEqual([
    'HeadingOne',
    'Paragraph',
    'KnowledgeSource',
  ]);
  expect(saveMdx(value, session)).toBe(source);
  leaves(list[0])[0].text = 'Meeting ';
  expect(saveMdx(value, session)).toContain(
    '# Meeting <TemplateValue name="date" />'
  );
});

test('new empty paragraphs at the end are not written as blank lines', () => {
  const { value, session, list } = blocks('Keep.\n\nGone.\n');
  const next = { [list[0].id]: list[0] } as Record<string, unknown>;
  next.empty = {
    id: 'empty',
    type: 'Paragraph',
    meta: { order: 1, depth: 0 },
    value: [{ id: 'p', type: 'paragraph', children: [{ text: '' }] }],
  };
  expect(saveMdx(next as never, session)).toBe('Keep.\n');
  expect(saveMdx(value, session)).toBe('Keep.\n\nGone.\n');
});
