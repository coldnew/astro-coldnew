import type { YooEditor } from '@yoopta/editor';
import { ATOMIC_BLOCKS } from './editor-deletion';
import { beginBlockPicking } from './touch-block-selection';

/** Safari restricts cross-host ranges; extending explicitly selects whole blocks. */
export function extendTouchTextSelection(
  editor: YooEditor,
  wholeParagraph = false
) {
  const selection = getSelection();
  if (editor.readOnly || !selection?.rangeCount || selection.isCollapsed)
    return;
  const range = selection.getRangeAt(0);
  const blockFor = (node: Node) =>
    (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
      '[data-yoopta-block-id]'
    );
  const first = blockFor(range.startContainer);
  const last = blockFor(range.endContainer);
  if (!first || !last || !editor.refElement?.contains(first)) return;
  const blocks = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const current = blocks.findIndex(
    (block) => block.id === last.dataset.yooptaBlockId
  );
  if (!wholeParagraph) {
    const start = blocks.findIndex(
      (block) => block.id === first.dataset.yooptaBlockId
    );
    if (start < 0 || !blocks[current + 1]) return;
    beginBlockPicking(
      first.dataset.yooptaBlockId ?? '',
      blocks.slice(start, current + 2).map((block) => block.id)
    );
    return;
  }
  const target = wholeParagraph
    ? blocks.find((block) => block.id === first.dataset.yooptaBlockId)
    : blocks[current + 1];
  if (!target || ATOMIC_BLOCKS.has(target.type)) return;
  const element = editor.refElement.querySelector(
    `[data-yoopta-block-id="${target.id}"]`
  );
  const leaves = [...(element?.querySelectorAll('[data-slate-string]') ?? [])];
  const start = wholeParagraph ? leaves[0]?.firstChild : range.startContainer;
  const end = leaves.at(-1)?.lastChild;
  if (!start || !end || end.nodeType !== Node.TEXT_NODE) return;
  const startOffset = wholeParagraph ? 0 : range.startOffset;
  const paint = () => {
    if (start.isConnected && end.isConnected)
      getSelection()?.setBaseAndExtent(
        start,
        startOffset,
        end,
        end.textContent?.length ?? 0
      );
  };
  paint();
  requestAnimationFrame(paint);
}
