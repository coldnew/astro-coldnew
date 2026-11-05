import type { YooEditor } from '@yoopta/editor';
import { createEditor } from 'slate';
import { expect, test } from 'vitest';
import { captureBlockRange } from './ai-scope';

test('capture validates selected text and returns a snapshot independent of live selection', () => {
  const slate = createEditor();
  slate.children = [
    {
      type: 'paragraph',
      children: [{ text: 'Before selected after.' }],
    } as any,
  ];
  slate.selection = {
    anchor: { path: [0, 0], offset: 7 },
    focus: { path: [0, 0], offset: 15 },
  };
  const editor = { blockEditorsMap: { target: slate } } as unknown as YooEditor;
  const snapshot = captureBlockRange(editor, 'target', 'selected');
  expect(snapshot).toBeDefined();
  slate.selection.anchor.offset = 0;
  expect(snapshot?.anchor.offset).toBe(7);
  expect(captureBlockRange(editor, 'target', 'selected')).toBeUndefined();
  expect(captureBlockRange(editor, 'missing', 'selected')).toBeUndefined();
  expect(captureBlockRange(editor, 'target', '')).toBeUndefined();
});
