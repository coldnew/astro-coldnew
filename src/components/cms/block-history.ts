import { type SlateEditor, type YooEditor, YooptaPlugin } from '@yoopta/editor';

/**
 * Yoopta 6.0.5 can merge pending Slate operations from different blocks into
 * the previous block's batch. Those operations then target the wrong editor
 * on undo. Give each block transition a new batch, without adding an undo step.
 */
export function isolateBlockHistory(
  slate: SlateEditor,
  editor: YooEditor,
  blockId: string
) {
  const apply = slate.apply;
  slate.apply = (operation) => {
    const stack = editor.historyStack.undos;
    const last = stack.at(-1)?.operations[0];
    if (
      operation.type === 'set_selection' ||
      last?.type !== 'set_slate' ||
      last.blockId === blockId
    ) {
      apply(operation);
      return;
    }
    const boundary = { operations: [], path: { ...editor.path } };
    stack.push(boundary);
    try {
      apply(operation);
    } finally {
      // The native history wrapper created the actual set_slate batch.
      const index = stack.indexOf(boundary);
      if (index !== -1 && boundary.operations.length === 0)
        stack.splice(index, 1);
    }
  };
  return slate;
}

export function withBlockHistory(plugin: YooptaPlugin<any, any>) {
  const original = plugin.getPlugin;
  return new YooptaPlugin<any, any>({
    ...original,
    extensions: (slate, editor, blockId) =>
      isolateBlockHistory(
        original.extensions?.(slate, editor, blockId) ?? slate,
        editor,
        blockId
      ),
  });
}
