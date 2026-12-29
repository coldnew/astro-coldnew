import type { YooEditor, YooptaContentValue } from '@yoopta/editor';
import type { ClipboardEvent } from 'react';
import {
  type Descendant as SlateDescendant,
  Editor as SlateEditor,
  Node as SlateNode,
  Range as SlateRange,
  Transforms as SlateTransforms,
} from 'slate';
import { loadMdx } from './mdx-adapter';
import { keepLineBreaks, normalizePasted, pasteKind } from './paste-markdown';

/**
 * Pasted Markdown in the visual editor: inline syntax goes into the line at
 * the caret, block syntax becomes blocks after it (replacing an empty
 * paragraph). Returns false, leaving the paste alone, for plain text or
 * when pasting into inputs or code.
 */
export function pasteMarkdownBlocks(
  event: ClipboardEvent<HTMLElement>,
  editor: YooEditor,
  onPasted: (count: number) => void
): boolean {
  const target = event.target instanceof Element ? event.target : null;
  if (
    !target?.closest('.yoopta-editor') ||
    target.closest(
      'input, textarea, select, .cms-code-block, [data-knowledge="source"]'
    )
  )
    return false;
  const text = event.clipboardData.getData('text/plain');
  const kind = pasteKind(text, event.clipboardData.getData('text/html'));
  if (!kind) return false;
  const source =
    kind === 'blocks'
      ? keepLineBreaks(normalizePasted(text))
      : normalizePasted(text);
  let parsed: YooptaContentValue;
  try {
    parsed = loadMdx(source).value;
  } catch {
    try {
      // Text that is not valid MDX (e.g. a stray "<" or "{") reads as Markdown.
      parsed = loadMdx(source, 'md').value;
    } catch {
      return false;
    }
  }
  const blocks = Object.values(parsed).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  if (!blocks.length) return false;
  const blockId = target.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset
    .yooptaBlockId;
  const current = blockId ? editor.getEditorValue()[blockId] : undefined;
  const slate = blockId ? editor.blockEditorsMap[blockId] : undefined;
  if (kind === 'inline') {
    const [first] = blocks;
    if (!slate?.selection || blocks.length !== 1 || first.type !== 'Paragraph')
      return false;
    event.preventDefault();
    event.stopPropagation();
    // Markdown parsing trims paragraph edges; keep the spaces that were pasted.
    const lead = /^[ \t]*/.exec(text)?.[0] ?? '';
    const trail = /[ \t]*$/.exec(text)?.[0] ?? '';
    const inline = [
      ...(lead ? [{ text: lead }] : []),
      ...structuredClone(
        (first.value[0] as { children: SlateDescendant[] }).children
      ),
      ...(trail ? [{ text: trail }] : []),
    ];
    SlateEditor.withoutNormalizing(slate, () => {
      if (slate.selection && !SlateRange.isCollapsed(slate.selection))
        SlateTransforms.delete(slate);
      SlateTransforms.insertNodes(slate, inline);
    });
    return true;
  }
  event.preventDefault();
  event.stopPropagation();
  const replaceCurrent = Boolean(
    current &&
      slate &&
      current.type === 'Paragraph' &&
      !SlateNode.string(slate).trim()
  );
  const at = current
    ? current.meta.order + (replaceCurrent ? 0 : 1)
    : Object.keys(editor.getEditorValue()).length;
  let last = '';
  editor.batchOperations(() => {
    if (replaceCurrent && current) editor.deleteBlock({ blockId: current.id });
    blocks.forEach((block, index) => {
      last = editor.insertBlock(block.type, {
        at: at + index,
        blockData: {
          id: block.id,
          value: block.value,
          meta: { ...block.meta, order: at + index },
        },
      });
    });
  });
  requestAnimationFrame(() =>
    editor.focusBlock(last, { waitExecution: false })
  );
  onPasted(blocks.length);
  return true;
}
