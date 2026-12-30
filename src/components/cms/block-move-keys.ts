import type { YooEditor } from '@yoopta/editor';

type KeyEvent = {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  preventDefault: () => void;
  stopPropagation: () => void;
};

/**
 * ⌘D duplicates the block; ⌘⇧↑ / ⌘⇧↓ move it one place (Ctrl on other
 * systems). Returns true when the key was handled.
 */
export function handleBlockMoveKeys(
  event: KeyEvent,
  editor: YooEditor,
  blockId: string | undefined
) {
  const duplicate = !event.shiftKey && event.key.toLowerCase() === 'd';
  const move =
    event.shiftKey && (event.key === 'ArrowUp' || event.key === 'ArrowDown');
  if (
    !blockId ||
    !(event.metaKey || event.ctrlKey) ||
    event.altKey ||
    !(duplicate || move)
  )
    return false;
  const block = editor.getEditorValue()[blockId];
  if (!block) return false;
  event.preventDefault();
  event.stopPropagation();
  if (duplicate) {
    editor.duplicateBlock({ blockId, focus: true });
    return true;
  }
  const count = Object.keys(editor.getEditorValue()).length;
  const to = block.meta.order + (event.key === 'ArrowUp' ? -1 : 1);
  if (to >= 0 && to < count) {
    editor.moveBlock(blockId, to);
    requestAnimationFrame(() =>
      editor.focusBlock(blockId, { waitExecution: false })
    );
  }
  return true;
}

const LIST_TYPES = ['BulletedList', 'NumberedList', 'TodoList'];

/** Tab indents a list item one level and Shift+Tab outdents it. */
export function handleListTabKey(
  event: KeyEvent,
  editor: YooEditor,
  blockId: string | undefined
) {
  if (event.key !== 'Tab' || event.metaKey || event.ctrlKey || event.altKey)
    return false;
  const block = blockId ? editor.getEditorValue()[blockId] : undefined;
  if (!block || !LIST_TYPES.includes(block.type)) return false;
  event.preventDefault();
  event.stopPropagation();
  if (event.shiftKey) editor.decreaseBlockDepth({ blockId: block.id });
  else editor.increaseBlockDepth({ blockId: block.id });
  return true;
}
