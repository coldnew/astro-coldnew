import type { YooEditor } from '@yoopta/editor';
import { createEditor } from 'slate';
import { expect, test } from 'vitest';
import {
  captureBlockRange,
  replaceSelectedText,
  selectedPostUrl,
  sourceAroundSelection,
  splitSelectedParagraph,
} from './ai-scope';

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

test('selected post conversion preserves rich fragments and rejects partial named links or stale ranges', () => {
  const slate = createEditor();
  const url = 'https://x.com/example/status/12345';
  slate.children = [
    {
      type: 'paragraph',
      children: [
        { text: 'Before ', bold: true },
        { type: 'link', props: { url }, children: [{ text: '作者貼文' }] },
        { text: ' after.', italic: true },
      ],
    },
  ] as any;
  const block = {
    id: 'target',
    type: 'Paragraph',
    meta: { order: 0 },
    value: slate.children,
  };
  const editor = {
    blockEditorsMap: { target: slate },
    getEditorValue: () => ({ target: block }),
  } as unknown as YooEditor;
  const range = {
    anchor: { path: [0, 1, 0], offset: 0 },
    focus: { path: [0, 1, 0], offset: 4 },
  };
  expect(selectedPostUrl(editor, 'target', range, '作者貼文')).toBe(url);
  expect(
    selectedPostUrl(
      editor,
      'target',
      { ...range, focus: { path: [0, 1, 0], offset: 2 } },
      '作者'
    )
  ).toBe('');
  const parts = splitSelectedParagraph(editor, {
    kind: 'selection',
    blockId: 'target',
    range,
    text: '作者貼文',
    body: '',
    postUrl: url,
  });
  expect((parts?.before[0] as any).children[0]).toEqual({
    text: 'Before ',
    bold: true,
  });
  expect((parts?.after[0] as any).children.at(-1)).toEqual({
    text: ' after.',
    italic: true,
  });
  expect(
    splitSelectedParagraph(editor, {
      kind: 'selection',
      blockId: 'target',
      range,
      text: 'stale',
      body: '',
      postUrl: url,
    })
  ).toBeUndefined();
  const toSource = (block: { value: unknown[] }) =>
    (block.value[0] as any).children.map((leaf: any) => leaf.text).join('');
  const target = {
    kind: 'selection' as const,
    blockId: 'target',
    range,
    text: '作者貼文',
    body: '',
    postUrl: url,
  };
  expect(sourceAroundSelection(editor, target, 'CARD', toSource)).toBe(
    'Before \n\nCARD\n\n after.'
  );
  expect(
    sourceAroundSelection(
      editor,
      { ...target, text: 'stale' },
      'CARD',
      toSource
    )
  ).toBe('CARD');
});

test('replacing a whole marked leaf preserves marks between unmarked neighbours', () => {
  const editor = createEditor();
  editor.children = [
    {
      type: 'paragraph',
      children: [
        { text: 'Before ' },
        { text: 'selected words', bold: true },
        { text: ' after.' },
      ],
    },
  ] as any;
  replaceSelectedText(
    editor,
    {
      anchor: { path: [0, 1], offset: 0 },
      focus: { path: [0, 1], offset: 14 },
    },
    'Rewritten selection'
  );
  expect((editor.children[0] as any).children).toEqual([
    { text: 'Before ' },
    { text: 'Rewritten selection', bold: true },
    { text: ' after.' },
  ]);
});
