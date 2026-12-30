import type { YooEditor, YooptaBlockData } from '@yoopta/editor';
import {
  type Descendant,
  Editor,
  Node,
  Range,
  type Range as SlateRange,
  Transforms,
} from 'slate';
import { normalizeXPostUrl } from './x-post-model';
export type AiTarget = {
  kind: 'block' | 'selection';
  blockId: string;
  text?: string;
  range?: SlateRange;
  body: string;
  postUrl?: string;
  anchor?: { left: number; bottom: number; blockTop: number };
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

/** Deleting an entire marked leaf can merge its unmarked neighbours first. */
export function replaceSelectedText(
  editor: import('slate').Editor,
  range: SlateRange,
  text: string
) {
  const fragment = { children: Editor.fragment(editor, range) };
  const first = Array.from(Node.texts(fragment)).find(
    ([leaf]) => leaf.text.length > 0
  )?.[0];
  Editor.withoutNormalizing(editor, () => {
    Transforms.insertNodes(editor, { ...first, text }, { at: range });
  });
}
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

/** Only a complete URL or complete named link is a conversion target. */
export function selectedPostUrl(
  editor: YooEditor,
  blockId: string,
  range: SlateRange | undefined,
  text: string
): string {
  const slate = editor.blockEditorsMap[blockId];
  if (!slate || !range) return '';
  try {
    if (Editor.string(slate, range) !== text) return '';
    try {
      return normalizeXPostUrl(text).url;
    } catch {
      /* Try a named link. */
    }
    for (const [node, path] of Editor.nodes(slate, {
      at: range,
      match: (node) => (node as any).type === 'link',
    })) {
      const linkRange = Editor.range(slate, path);
      const overlap = Range.intersection(range, linkRange);
      if (
        Node.string(node) !== text ||
        !overlap ||
        !Range.equals(overlap, linkRange)
      )
        continue;
      return normalizeXPostUrl((node as any).props?.url).url;
    }
  } catch {
    /* A stale or cross-block range must not be converted. */
  }
  return '';
}
export function splitSelectedParagraph(editor: YooEditor, target: AiTarget) {
  const block = editor.getEditorValue()[target.blockId];
  const slate = editor.blockEditorsMap[target.blockId];
  const range = target.range;
  if (
    block?.type !== 'Paragraph' ||
    !slate ||
    !range ||
    !target.text ||
    selectedPostUrl(editor, target.blockId, range, target.text) !==
      target.postUrl
  )
    return;
  const [start, end] = Range.edges(range);
  return {
    block,
    before: Editor.fragment(slate, {
      anchor: Editor.start(slate, []),
      focus: start,
    }),
    after: Editor.fragment(slate, {
      anchor: end,
      focus: Editor.end(slate, []),
    }),
  };
}

/**
 * The MDX that replaces a paragraph when the selected link in it becomes
 * `insertion` (e.g. a card): the text before and after stays as its own
 * paragraphs, empty sides are dropped. Without a matching selection it is
 * just `insertion`. `toSource` writes one block as MDX.
 */
export function sourceAroundSelection(
  editor: YooEditor,
  target: AiTarget,
  insertion: string,
  toSource: (block: YooptaBlockData) => string
) {
  const parts = splitSelectedParagraph(editor, target);
  if (!parts) return insertion;
  const side = (value: Descendant[]) =>
    value.some((node) => Node.string(node).trim())
      ? toSource({ ...parts.block, value } as YooptaBlockData)
      : '';
  return [side(parts.before), insertion, side(parts.after)]
    .filter(Boolean)
    .join('\n\n');
}
