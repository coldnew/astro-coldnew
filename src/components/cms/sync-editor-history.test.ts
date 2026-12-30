import type { YooEditor } from '@yoopta/editor';
import { expect, it } from 'vitest';
import { loadMdx, saveMdx } from './mdx-adapter';
import { dropHistoryTouching, retainSyncHistory } from './sync-editor-history';

it('keeps undo for untouched local text blocks, remaps ordering and preserves raw source', () => {
  const before = loadMdx('Local text.\n\nRemote text.\n');
  const blocks = Object.values(before.value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const local = blocks[0];
  const undo = {
    operations: [{ type: 'set_slate', blockId: local.id }],
    path: { current: 0, selected: null },
  };
  const unsafe = {
    operations: [{ type: 'set_editor_value' }],
    path: { current: 0, selected: null },
  };
  const slate = { children: local.value };
  const editor = {
    blockEditorsMap: { [local.id]: slate },
    getEditorValue: () => before.value,
    historyStack: { undos: [unsafe, undo], redos: [] },
  } as unknown as YooEditor;
  const next = loadMdx('Inserted remote.\n\nLocal text.\n\nChanged remote.\n');
  const history = retainSyncHistory(editor, next.value, next.session);
  expect(history.editors[local.id]).toBe(slate);
  expect(history.undos).toHaveLength(1);
  expect(history.undos[0].path.current).toBe(1);
  expect(next.value[local.id].value).toEqual(local.value);
  expect(saveMdx(next.value, next.session)).toBe(
    'Inserted remote.\n\nLocal text.\n\nChanged remote.\n'
  );
});

it('does not retain undo on blocks changed remotely', () => {
  const before = loadMdx('Original.\n');
  const id = Object.keys(before.value)[0];
  const editor = {
    getEditorValue: () => before.value,
    historyStack: {
      undos: [
        {
          operations: [{ type: 'set_slate', blockId: id }],
          path: { current: 0, selected: null },
        },
      ],
      redos: [],
    },
  } as unknown as YooEditor;
  const next = loadMdx('Remote.\n');
  expect(retainSyncHistory(editor, next.value, next.session).undos).toEqual([]);
});

it('drops the undo steps from the first one that touches a replaced block', () => {
  const step = (...operations: object[]) => ({
    operations,
    path: { current: 0, selected: null },
  });
  const old = step({ type: 'set_slate', blockId: 'a' });
  const touch = step({ type: 'set_slate', blockId: 'b' });
  const keep = step(
    { type: 'set_slate', blockId: 'a' },
    { type: 'set_block_path' }
  );
  const editor = {
    historyStack: { undos: [old, touch, keep], redos: [touch] },
  } as unknown as YooEditor;
  dropHistoryTouching(editor, new Set(['b']));
  expect(editor.historyStack.undos).toEqual([keep]);
  expect(editor.historyStack.redos).toEqual([]);
});
