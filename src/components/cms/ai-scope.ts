import type { YooEditor } from '@yoopta/editor';
import { Editor, Range, type Range as SlateRange } from 'slate';
export type AiTarget = {
  kind: 'block' | 'selection';
  blockId: string;
  text?: string;
  range?: SlateRange;
  body: string;
};
export const AI_EDITABLE_TYPES = new Set([
  'Paragraph',
  'HeadingOne',
  'HeadingTwo',
  'HeadingThree',
  'Blockquote',
  'BulletedList',
  'NumberedList',
  'TodoList',
  'KnowledgeCallout',
]);
export function captureBlockRange(
  editor: YooEditor,
  blockId: string,
  selectedText: string
): SlateRange | undefined {
  const slate = editor.blockEditorsMap[blockId];
  if (!slate?.selection || Range.isCollapsed(slate.selection) || !selectedText)
    return;
  try {
    if (Editor.string(slate, slate.selection) !== selectedText) return;
    return {
      anchor: {
        ...slate.selection.anchor,
        path: [...slate.selection.anchor.path],
      },
      focus: {
        ...slate.selection.focus,
        path: [...slate.selection.focus.path],
      },
    };
  } catch {
    return;
  }
}
