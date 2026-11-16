import type { YooEditor } from '@yoopta/editor';

/**
 * Yoopta reports a block's text to its document, and so to `onChange`, from a
 * background task where the browser has `scheduler.postTask`. Until that task
 * runs, only the block's Slate editor holds what was typed.
 */
type ReportingEditor = Pick<
  YooEditor,
  'blockEditorsMap' | 'getEditorValue' | 'updateBlock'
>;

/** Blocks whose live Slate content has not reached the Yoopta document yet. */
export function unreportedBlocks(editor: ReportingEditor) {
  const value = editor.getEditorValue();
  return Object.keys(editor.blockEditorsMap ?? {}).filter(
    (id) =>
      value[id] !== undefined &&
      editor.blockEditorsMap[id].children !== value[id].value
  );
}

/**
 * Report pending block edits now, as the deferred task would have. Call before
 * deciding whether the editor may be replaced. Returns the reported block IDs.
 */
export function flushBlockReports(editor: ReportingEditor) {
  const pending = unreportedBlocks(editor);
  for (const id of pending) {
    const slate = editor.blockEditorsMap[id];
    if (slate) editor.updateBlock(id, { value: slate.children as never });
  }
  return pending;
}

/**
 * Drop a deferred report once the block holds other content: a later edit
 * reports itself, and after a reload the old text must not be written into
 * the newly loaded revision.
 */
export function ignoreSupersededReports<T extends ReportingEditor>(editor: T) {
  const update = editor.updateBlock;
  editor.updateBlock = (id, data) => {
    const slate = editor.blockEditorsMap?.[id];
    if (data.value === undefined || !slate || data.value === slate.children)
      return update(id, data);
    const { value: _superseded, ...rest } = data;
    if (Object.keys(rest).length) update(id, rest);
  };
  return editor;
}
