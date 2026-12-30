import type { YooEditor, YooptaContentValue } from '@yoopta/editor';
import type { MdxSession } from './mdx-adapter';
import { refreshedBlocks } from './refresh-position';

const signature = (block: { type: string; value: unknown }) =>
  JSON.stringify(block, (key, value) =>
    key === 'id' || key === 'order' ? undefined : value
  );

/** Keep local text undo only on unchanged blocks; never let undo restore a whole stale page. */
export function retainSyncHistory(
  editor: YooEditor,
  value: YooptaContentValue,
  session: MdxSession
) {
  const before = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const after = Object.values(value).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const retained = new Map<string, number>();
  const ids = new Map<string, string>();
  for (const [oldIndex, newIndex] of refreshedBlocks(
    before.map(({ type, value }) => ({ type, value })),
    after.map(({ type, value }) => ({ type, value }))
  )) {
    const old = before[oldIndex];
    const next = after[newIndex];
    if (signature(old) !== signature(next)) continue;
    ids.set(next.id, old.id);
    retained.set(old.id, next.meta.order);
    const original = session.originals.get(next.id);
    session.originals.delete(next.id);
    if (original) session.originals.set(old.id, original);
    delete value[next.id];
    value[old.id] = { ...old, meta: { ...next.meta } };
  }
  for (const group of session.lists?.values() ?? [])
    group.ids = group.ids.map((id) => ids.get(id) ?? id);
  const keep = (stack: typeof editor.historyStack.undos) => {
    let start = stack.length;
    while (
      start > 0 &&
      stack[start - 1].operations.every((op) =>
        op.type === 'set_slate'
          ? retained.has(op.blockId)
          : op.type === 'set_block_path' || op.type === 'validate_block_paths'
      )
    )
      start--;
    return stack.slice(start).map((entry) => ({
      ...entry,
      path: {
        ...entry.path,
        current:
          entry.path.current === null
            ? null
            : (retained.get(before[entry.path.current]?.id) ?? null),
      },
    }));
  };
  return {
    editors: Object.fromEntries(
      [...retained.keys()].flatMap((id) =>
        editor.blockEditorsMap?.[id] ? [[id, editor.blockEditorsMap[id]]] : []
      )
    ),
    undos: keep(editor.historyStack.undos),
    redos: keep(editor.historyStack.redos),
  };
}

/**
 * Before blocks are replaced in place by a sync: keeps only the most recent
 * undo and redo steps that touch none of the `changed` blocks (only
 * ordering steps besides), so undo never edits text that was replaced.
 */
export function dropHistoryTouching(editor: YooEditor, changed: Set<string>) {
  for (const name of ['undos', 'redos'] as const) {
    const stack = editor.historyStack[name];
    let start = stack.length;
    while (
      start > 0 &&
      stack[start - 1].operations.every((op) =>
        op.type === 'set_slate'
          ? !changed.has(op.blockId)
          : op.type === 'set_block_path' || op.type === 'validate_block_paths'
      )
    )
      start--;
    editor.historyStack[name] = stack.slice(start);
  }
}
