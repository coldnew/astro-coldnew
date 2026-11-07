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
