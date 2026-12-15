import type { YooEditor } from '@yoopta/editor';

type CaretElement = Pick<Element, 'closest'> | null | undefined;

/**
 * Yoopta learns the current block from mouse events. After a touch tap or a
 * restored focus it can point nowhere, and then Enter skips Yoopta's split and
 * falls through to Slate, which breaks the line inside the block: on iOS the
 * new lines and what is typed on them never reach the saved document.
 * Point the editor at the block that holds the caret.
 */
export function syncPathToCaret(
  editor: Pick<YooEditor, 'path' | 'setPath' | 'getEditorValue'>,
  caret: CaretElement
) {
  const id = caret
    ?.closest('[data-yoopta-block-id]')
    ?.getAttribute('data-yoopta-block-id');
  const order = id ? editor.getEditorValue()[id]?.meta.order : undefined;
  if (order !== undefined && editor.path.current !== order)
    editor.setPath({ current: order });
}

export function caretElement(): CaretElement {
  const node = window.getSelection()?.anchorNode;
  return node?.nodeType === 1 ? (node as Element) : node?.parentElement;
}
