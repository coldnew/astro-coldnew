import { createYooptaEditor } from '@yoopta/editor';
import { Editor, Node, type Point } from 'slate';
import type { ReactEditor } from 'slate-react';
import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';
import {
  applySelectionColor,
  type ColorPart,
  prepareSelectionColor,
  selectionColorValue,
} from './selection-colors';

const source =
  'Before **alpha** after.\n\nMiddle [link](https://example.com).\n\nLast omega suffix.\n\n<Unknown keep={items.map(x => x)} />\n';
function setup() {
  const loaded = loadMdx(source);
  const editor = createYooptaEditor({ plugins: [] });
  editor.setEditorValue(structuredClone(loaded.value));
  editor.historyStack.undos = [];
  for (const slate of Object.values(editor.blockEditorsMap))
    slate.isInline = (node) => (node as { type?: string }).type === 'link';
  const blocks = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const point = (slate: ReactEditor, offset: number): Point => {
    let at = 0;
    for (const [leaf, path] of Node.texts(slate)) {
      if (at + leaf.text.length >= offset) return { path, offset: offset - at };
      at += leaf.text.length;
    }
    throw new Error('Offset outside source');
  };
  const part = (index: number, from = 0, to?: number): ColorPart => {
    const block = blocks[index],
      slate = editor.blockEditorsMap[block.id] as ReactEditor;
    return {
      blockId: block.id,
      type: block.type,
      order: block.meta.order,
      slate,
      range: {
        anchor: point(slate, from),
        focus: point(slate, to ?? Editor.string(slate, []).length),
      },
      children: JSON.stringify(slate.children),
    };
  };
  return { editor, loaded, blocks, part };
}

test('cross-block changes preserve prefix, suffix, links and opaque MDX in one reversible history entry', () => {
  const { editor, loaded, blocks, part } = setup();
  const parts = [part(0, 7), part(1), part(2, 0, 10)];
  const originals = parts.map((part) => structuredClone(part.slate.children));
  const opaque = editor.getEditorValue()[blocks[3].id];
  const after = applySelectionColor(editor, parts, 'color', 'red');
  expect(selectionColorValue(after, 'color')).toBe('red');
  expect(editor.historyStack.undos).toHaveLength(1);
  expect(parts.map((part) => Editor.string(part.slate, []))).toEqual([
    'Before alpha after.',
    'Middle link.',
    'Last omega suffix.',
  ]);
  expect(editor.getEditorValue()[blocks[3].id]).toBe(opaque);
  const mdx = saveMdx(editor.getEditorValue(), loaded.session);
  expect(mdx).toContain('Before <Mark color="red">');
  expect(mdx).toContain('</Mark> suffix.');
  expect(mdx).toContain('](https://example.com)');
  expect(mdx).toContain('<Unknown keep={items.map(x => x)} />');
  const colored = parts.map((part) => structuredClone(part.slate.children));
  // Browser tests cover React's model synchronization; these assertions use
  // actual Slate trees and Yoopta's public Undo/Redo operations.
  editor.undo({ scroll: false });
  expect(parts.map((part) => part.slate.children)).toEqual(originals);
  expect(editor.historyStack.redos).toHaveLength(1);
  editor.redo({ scroll: false });
  expect(parts.map((part) => part.slate.children)).toEqual(colored);
});

test('planning is immutable and unknown colors fail before modifying any source', () => {
  const { editor, part } = setup();
  const parts = [part(0, 7), part(1), part(2, 0, 10)];
  const before = JSON.stringify(editor.getEditorValue());
  expect(prepareSelectionColor(parts, 'bg', 'yellow')).toHaveLength(3);
  expect(JSON.stringify(editor.getEditorValue())).toBe(before);
  expect(() => applySelectionColor(editor, parts, 'bg', 'url(secret)')).toThrow(
    '不支援'
  );
  expect(JSON.stringify(editor.getEditorValue())).toBe(before);
  expect(editor.historyStack.undos).toHaveLength(0);
});

test('mixed values and resetting a background retain text colors and inline formatting', () => {
  const { editor, part } = setup();
  applySelectionColor(editor, [part(0, 7)], 'color', 'purple');
  expect(selectionColorValue([part(0, 7), part(1)], 'color')).toBeNull();
  applySelectionColor(editor, [part(0, 7), part(1)], 'bg', 'yellow');
  applySelectionColor(editor, [part(0, 7), part(1)], 'bg', '');
  expect(selectionColorValue([part(0, 7), part(1)], 'bg')).toBe('');
  expect(selectionColorValue([part(0, 7)], 'color')).toBe('purple');
  expect(
    [...Node.texts(editor.blockEditorsMap[part(0).blockId])].some(
      ([leaf]) => (leaf as { bold?: boolean }).bold && leaf.text === 'alpha'
    )
  ).toBe(true);
});

test('a stale last block, reordering, read-only state or unsupported source cannot partially change the first block', () => {
  for (const fault of ['stale', 'order', 'readonly', 'opaque']) {
    const { editor, part } = setup();
    const parts = [part(0, 7), fault === 'opaque' ? part(3) : part(1)];
    const first = JSON.stringify(parts[0].slate.children);
    if (fault === 'stale') parts[1].slate.children = [];
    if (fault === 'order') parts[1].order = -1;
    if (fault === 'readonly') editor.readOnly = true;
    expect(() => applySelectionColor(editor, parts, 'color', 'red')).toThrow();
    expect(JSON.stringify(parts[0].slate.children)).toBe(first);
    expect(editor.historyStack.undos).toHaveLength(0);
  }
});

test('an application failure rolls back earlier Slate changes and restores history recording', () => {
  const { editor, part } = setup();
  const parts = [part(0, 7), part(1)];
  const before = parts.map((part) => structuredClone(part.slate.children));
  const apply = parts[1].slate.apply;
  parts[1].slate.apply = () => {
    throw new Error('fixture application failure');
  };
  expect(() => applySelectionColor(editor, parts, 'bg', 'yellow')).toThrow(
    '已保留原文'
  );
  expect(parts.map((part) => part.slate.children)).toEqual(before);
  expect(editor.historyStack.undos).toHaveLength(0);
  expect(editor.isSavingHistory()).not.toBe(false);
  parts[1].slate.apply = apply;
  applySelectionColor(editor, [part(0, 7), part(1)], 'bg', 'yellow');
  expect(editor.historyStack.undos).toHaveLength(1);
});

test('UTF-16 boundaries survive emoji, Chinese and combining characters without text matching', () => {
  const text = '甲😀乙 e\u0301尾';
  const loaded = loadMdx(text);
  const editor = createYooptaEditor({ plugins: [] });
  editor.setEditorValue(loaded.value);
  const block = Object.values(editor.children)[0],
    slate = editor.blockEditorsMap[block.id] as ReactEditor;
  const part: ColorPart = {
    blockId: block.id,
    type: block.type,
    order: block.meta.order,
    slate,
    range: {
      anchor: { path: [0, 0], offset: 1 },
      focus: { path: [0, 0], offset: 7 },
    },
    children: JSON.stringify(slate.children),
  };
  const [after] = applySelectionColor(editor, [part], 'color', 'green');
  expect(Editor.string(slate, [])).toBe(text);
  expect(Editor.string(slate, after.range)).toBe(text.slice(1, 7));
  expect(slate.children[0]).toMatchObject({
    children: [
      { text: '甲' },
      { text: '😀乙 e\u0301', color: 'green' },
      { text: '尾' },
    ],
  });
});
