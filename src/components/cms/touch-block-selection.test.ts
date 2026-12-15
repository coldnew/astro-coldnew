import { createYooptaEditor } from '@yoopta/editor';
import { expect, test } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';
import {
  movePickedBlocks,
  PICK_BLOCKS_EVENT,
  pickAllBlocks,
} from './touch-block-selection';

function setup() {
  const loaded = loadMdx('Alpha.\n\nBravo.\n\nCharlie.\n\nDelta.\n');
  const editor = createYooptaEditor({ plugins: [] });
  editor.setEditorValue(loaded.value);
  editor.historyStack.undos = [];
  const ids = Object.values(editor.getEditorValue())
    .sort((a, b) => a.meta.order - b.meta.order)
    .map((block) => block.id);
  const text = () => saveMdx(editor.getEditorValue(), loaded.session, () => '');
  return { editor, ids, text };
}

test('moves a contiguous selection together and restores it with one undo', () => {
  const { editor, ids, text } = setup();
  movePickedBlocks(editor, ids.slice(0, 3), 1);
  expect(text()).toBe('Delta.\n\nAlpha.\n\nBravo.\n\nCharlie.\n');
  expect(editor.historyStack.undos).toHaveLength(1);
  editor.undo({ scroll: false });
  expect(text()).toBe('Alpha.\n\nBravo.\n\nCharlie.\n\nDelta.\n');
});

test('non-adjacent selected blocks keep document order in both directions', () => {
  const { editor, ids, text } = setup();
  movePickedBlocks(editor, [ids[1], ids[3]], -1);
  expect(text()).toBe('Bravo.\n\nAlpha.\n\nDelta.\n\nCharlie.\n');
  movePickedBlocks(editor, [ids[1], ids[3]], 1);
  expect(text()).toBe('Alpha.\n\nBravo.\n\nCharlie.\n\nDelta.\n');
});

test('boundaries, removed ids and read-only editors leave content unchanged', () => {
  const { editor, ids, text } = setup();
  const before = text();
  movePickedBlocks(editor, [ids[0]], -1);
  movePickedBlocks(editor, [ids[3]], 1);
  movePickedBlocks(editor, ['removed'], 1);
  editor.readOnly = true;
  movePickedBlocks(editor, [ids[0]], 1);
  expect(text()).toBe(before);
  expect(editor.historyStack.undos).toHaveLength(0);
});

test('select all picks every block in document order', () => {
  const { editor, ids } = setup();
  // Node test run: an EventTarget stands in for window.
  Object.assign(globalThis, { window: new EventTarget() });
  let picked: string[] | undefined;
  const seen = (event: Event) => {
    picked = (event as CustomEvent<{ blockIds: string[] }>).detail.blockIds;
  };
  window.addEventListener(PICK_BLOCKS_EVENT, seen);
  pickAllBlocks(editor);
  window.removeEventListener(PICK_BLOCKS_EVENT, seen);
  expect(picked).toEqual(ids);
});
