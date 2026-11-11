import type { YooEditor } from '@yoopta/editor';
import { Node } from 'slate';

/**
 * A click in the empty space below the last block puts the caret on an
 * empty line at the end, as in Notion: the last block itself when it is an
 * empty paragraph, otherwise a new paragraph added after it.
 * Returns true when the click was handled.
 */
export function handleTailClick(
  event: {
    button: number;
    clientY: number;
    target: EventTarget | null;
    preventDefault: () => void;
  },
  editor: YooEditor,
  root: HTMLElement
) {
  if (event.button !== 0 || editor.readOnly) return false;
  const target = event.target instanceof Element ? event.target : null;
  // Only the bare editor surface, never a block, button or popover.
  if (
    !target ||
    target.closest(
      '[data-yoopta-block-id], button, a, input, textarea, select, [role="dialog"], [role="menu"]'
    )
  )
    return false;
  const blocks = Object.values(editor.getEditorValue());
  if (!blocks.length) return false;
  const last = blocks.reduce((a, b) => (b.meta.order > a.meta.order ? b : a));
  const element = root.querySelector(
    `[data-yoopta-block-id="${CSS.escape(last.id)}"]`
  );
  if (!element || event.clientY <= element.getBoundingClientRect().bottom)
    return false;
  event.preventDefault();
  const slate = editor.blockEditorsMap[last.id];
  const emptyParagraph =
    last.type === 'Paragraph' && slate && Node.string(slate) === '';
  if (emptyParagraph) editor.focusBlock(last.id);
  else
    editor.insertBlock('Paragraph', { at: last.meta.order + 1, focus: true });
  return true;
}
