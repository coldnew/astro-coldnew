import type { YooEditor } from '@yoopta/editor';
import { Editor, Element, Node, Range, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import { uniqueId } from './browser-utils';
import { caretAtStart } from './enter-follow';

/** Blocks whose lines live inside one editor block. */
const CONTAINERS = new Set(['KnowledgeCallout', 'KnowledgeToggle']);
const type = (node: unknown) =>
  Element.isElement(node) ? (node as { type?: string }).type : undefined;

/**
 * Enter inside a callout or toggle, as in Notion:
 * - in the toggle's title it starts the toggle's first line instead of a
 *   second title;
 * - inside the content it adds a line with its own id;
 * - on an empty last line it leaves the block and starts a normal line
 *   below it, so a new paragraph is always one Enter away.
 * Returns true when the key was handled.
 */
export function handleContainerKeys(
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
    event.key !== 'Enter' ||
    event.shiftKey ||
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
    ?.closest('[data-yoopta-block-id]')
    ?.getAttribute('data-yoopta-block-id');
  const block = blockId ? editor.getEditorValue()[blockId] : undefined;
  const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
  if (!block || !slate?.selection || !CONTAINERS.has(block.type)) return false;
  // Lines sit at [root, line].
  const line = Editor.above(slate, {
    match: (node) =>
      type(node) === 'knowledge-paragraph' ||
      type(node) === 'knowledge-toggle-summary',
  });
  if (!line || line[1].length !== 2) return false;
  const [node, path] = line;
  event.preventDefault();
  if (!Range.isCollapsed(slate.selection)) Transforms.delete(slate);

  const root = Node.get(slate, [0]) as Element;
  const isLast = path[1] === root.children.length - 1;
  const empty = Node.string(node) === '';
  if (type(node) === 'knowledge-paragraph' && empty && isLast) {
    // An empty last line means "done here": drop it and continue below.
    if (root.children.length > (block.type === 'KnowledgeToggle' ? 2 : 1))
      Transforms.removeNodes(slate, { at: path });
    // The block keeps no caret and no focus. Removing the line re-renders
    // it, and slate-react ignores a blur while it re-syncs the page's
    // selection; still counted as focused, its next render would pull the
    // caret back onto its last line (Firefox then types there).
    Transforms.deselect(slate);
    ReactEditor.blur(slate as ReactEditor);
    const at = block.meta.order + 1;
    const id = editor.insertBlock('Paragraph', { at });
    const next = editor.blockEditorsMap[id];
    try {
      if (!next) throw new Error('New line is not ready');
      caretAtStart(editor, next, at);
    } catch {
      editor.focusBlock(id);
    }
    return true;
  }
  Transforms.splitNodes(slate, { always: true });
  const next = Editor.above(slate, {
    match: (candidate) => Element.isElement(candidate),
  });
  if (next)
    // The new line is always body text with its own id.
    Transforms.setNodes(
      slate,
      { id: uniqueId(), type: 'knowledge-paragraph' } as never,
      { at: next[1] }
    );
  return true;
}
