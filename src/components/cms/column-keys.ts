import type { YooEditor } from '@yoopta/editor';
import { Editor, Element, Path, Range, Transforms } from 'slate';
import { uniqueId } from './browser-utils';

const isParagraph = (node: unknown) =>
  Element.isElement(node) &&
  (node as { type?: string }).type === 'knowledge-paragraph';

/**
 * Inside a columns block, Enter, Backspace and Delete work on the column's
 * own paragraphs instead of creating, merging or deleting editor blocks.
 * Returns true when the key was handled.
 */
export function handleColumnKeys(
  event: {
    key: string;
    shiftKey: boolean;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    preventDefault: () => void;
    nativeEvent: { isComposing?: boolean };
  },
  editor: YooEditor
) {
  if (
    !['Enter', 'Backspace', 'Delete'].includes(event.key) ||
    (event.key === 'Enter' && event.shiftKey) ||
    event.metaKey ||
    event.ctrlKey ||
    event.altKey ||
    event.nativeEvent.isComposing
  )
    return false;
  const anchor = window.getSelection()?.anchorNode;
  const element =
    anchor instanceof HTMLElement ? anchor : anchor?.parentElement;
  const blockId = element
    ?.closest('[data-knowledge="columns"]')
    ?.closest('[data-yoopta-block-id]')
    ?.getAttribute('data-yoopta-block-id');
  const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
  if (!slate?.selection) return false;
  const paragraph = Editor.above(slate, { match: isParagraph });
  // Paragraphs sit at [root, column, paragraph].
  if (!paragraph || paragraph[1].length !== 3) return false;
  const path = paragraph[1];
  event.preventDefault();
  if (event.key === 'Enter') {
    Transforms.splitNodes(slate, { always: true, match: isParagraph });
    const next = Editor.above(slate, { match: isParagraph });
    // The new line needs its own id.
    if (next)
      Transforms.setNodes(slate, { id: uniqueId() } as never, { at: next[1] });
    return true;
  }
  if (!Range.isCollapsed(slate.selection)) {
    Transforms.delete(slate);
    return true;
  }
  const point = slate.selection.anchor;
  if (event.key === 'Backspace') {
    if (!Editor.isStart(slate, point, path)) Editor.deleteBackward(slate);
    // The first line of a column has nothing of its own to join.
    else if (path[2] > 0) Transforms.mergeNodes(slate, { at: path });
    return true;
  }
  const lines = (Editor.node(slate, Path.parent(path))[0] as Element).children
    .length;
  if (!Editor.isEnd(slate, point, path)) Editor.deleteForward(slate);
  else if (path[2] < lines - 1)
    Transforms.mergeNodes(slate, { at: Path.next(path) });
  return true;
}
