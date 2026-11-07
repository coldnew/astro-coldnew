import type { YooEditor } from '@yoopta/editor';
import { Editor, Node, type Point, Range as SlateRange } from 'slate';
import { ReactEditor } from 'slate-react';
import {
  editorOffsetsForTarget,
  projectAnnotationText,
  resolveAnnotationTarget,
  targetFromEditorRange,
  targetFromSourceRange,
} from '../../lib/annotation-projection.mjs';
import { captureBlockRange } from './ai-scope';
import { type MdxSession, serializeMdxWithSpans } from './mdx-adapter';
import { sourceEditorFor } from './source-editor';

export type AnnotationTarget =
  | { type: 'page' }
  | {
      type: 'text';
      quote: { exact: string; prefix?: string; suffix?: string };
      position?: { start: number; end: number };
      sourceHash?: string;
      occurrences?: number;
    };
export type AnnotationScope = {
  blockId: string;
  selectedText: string;
  range?: SlateRange;
  selectionUnsupported?: boolean;
};
export type AnnotationSelection = {
  target: AnnotationTarget;
  markdown: string;
  rect: { left: number; bottom: number };
};
export function captureAnnotationSelection(
  editor: YooEditor,
  session: MdxSession | null,
  mode: string,
  fallback: (value: ReturnType<YooEditor['getEditorValue']>) => string,
  scope?: AnnotationScope
): AnnotationSelection | undefined {
  if (scope?.selectionUnsupported)
    throw new Error(
      '跨區塊選取尚未支援文字批注，請在同一段落或標題內選取；也可新增整頁備忘'
    );
  if (mode === 'markdown') {
    const source = sourceEditorFor(document.activeElement);
    if (!source || source.selectionStart === source.selectionEnd) return;
    const target = targetFromSourceRange(
      projectAnnotationText(source.value, session?.format),
      source.selectionStart,
      source.selectionEnd
    );
    const rect = document.activeElement?.getBoundingClientRect();
    return {
      target,
      markdown: source.value,
      rect: { left: rect?.left ?? 32, bottom: (rect?.top ?? 100) + 44 },
    };
  }
  const selection = window.getSelection();
  if (!session || (!scope && (!selection?.rangeCount || selection.isCollapsed)))
    return;
  const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  const parent = selection?.anchorNode?.parentElement;
  const element = scope
    ? document.querySelector<HTMLElement>(
        `[data-yoopta-block-id="${CSS.escape(scope.blockId)}"]`
      )
    : parent?.closest<HTMLElement>('[data-yoopta-block-id]');
  const id = element?.dataset.yooptaBlockId;
  if (
    !element ||
    !id ||
    (!scope && !element.contains(selection?.focusNode ?? null))
  )
    return;
  const selectedText = scope?.selectedText ?? selection?.toString() ?? '';
  const slate = editor.blockEditorsMap[id];
  let slateRange = scope
    ? (scope.range ??
      (scope.selectedText
        ? captureBlockRange(editor, id, selectedText)
        : slate
          ? Editor.range(slate, [])
          : undefined))
    : captureBlockRange(editor, id, selectedText);
  if (slate && !slateRange && range) {
    const mapped = ReactEditor.toSlateRange(slate as ReactEditor, range, {
      exactMatch: true,
      suppressThrow: true,
    });
    if (mapped && Editor.string(slate, mapped) === selectedText)
      slateRange = mapped;
    // Native selections can precede Slate's selection update (notably Firefox).
    // Accept DOM offsets only when the whole editable text agrees exactly.
    if (!slateRange) {
      const editable = parent?.closest('[contenteditable="true"]');
      if (
        editable &&
        editable.textContent === Node.string(slate) &&
        editable.contains(range.endContainer)
      ) {
        const before = document.createRange();
        before.selectNodeContents(editable);
        before.setEnd(range.startContainer, range.startOffset);
        const start = before.toString().length;
        const anchor = pointAt(slate, start);
        const focus = pointAt(slate, start + selectedText.length);
        if (
          anchor &&
          focus &&
          Editor.string(slate, { anchor, focus }) === selectedText
        )
          slateRange = { anchor, focus };
      }
    }
  }
  if (!slate || !slateRange) return;
  if (
    scope?.selectedText &&
    Editor.string(slate, slateRange) !== scope.selectedText
  )
    throw new Error('選取內容已變更，請重新選取原文');
  const serialized = serializeMdxWithSpans(
    editor.getEditorValue(),
    session,
    fallback
  );
  const span = serialized.spans.get(id);
  if (!span) throw new Error('此區塊尚未支援文字批注，可先加入整頁備忘');
  const [start, end] = SlateRange.edges(slateRange);
  const from = Editor.string(slate, {
    anchor: Editor.start(slate, []),
    focus: start,
  }).length;
  const to = Editor.string(slate, {
    anchor: Editor.start(slate, []),
    focus: end,
  }).length;
  const target = targetFromEditorRange(
    projectAnnotationText(serialized.markdown, session.format),
    {
      sourceStart: span.start,
      sourceEnd: span.end,
      text: Node.string(slate),
      start: from,
      end: to,
    }
  );
  const rect =
    range?.getBoundingClientRect() ?? element.getBoundingClientRect();
  return {
    target,
    markdown: serialized.markdown,
    rect: { left: rect.left, bottom: rect.bottom },
  };
}
function pointAt(
  editor: Parameters<typeof Node.texts>[0],
  offset: number
): Point | undefined {
  let position = 0;
  for (const [leaf, path] of Node.texts(editor)) {
    if (offset <= position + leaf.text.length)
      return { path, offset: offset - position };
    position += leaf.text.length;
  }
}
export function annotationDomRanges(
  editor: YooEditor,
  session: MdxSession,
  projection: ReturnType<typeof projectAnnotationText>,
  values: { id: string; target: AnnotationTarget }[],
  fallback: (value: ReturnType<YooEditor['getEditorValue']>) => string
) {
  const serialized = serializeMdxWithSpans(
    editor.getEditorValue(),
    session,
    fallback
  );
  if (
    projectAnnotationText(serialized.markdown, session.format).sourceHash !==
    projection.sourceHash
  )
    return [];
  const output: {
    id: string;
    blockId: string;
    range: Range;
    slateRange: SlateRange;
  }[] = [];
  for (const value of values) {
    const location = resolveAnnotationTarget(projection, value.target);
    if (location.state !== 'linked') continue;
    const block = projection.blocks[location.blockIndex];
    const entry = [...serialized.spans].find(
      ([, span]) =>
        span.start === block.sourceStart && span.end === block.sourceEnd
    );
    if (!entry) continue;
    const [blockId] = entry;
    const slate = editor.blockEditorsMap[blockId];
    if (!slate) continue;
    const offsets = editorOffsetsForTarget(
      projection,
      value.target,
      Node.string(slate)
    );
    if (!offsets) continue;
    const anchor = pointAt(slate, offsets.start),
      focus = pointAt(slate, offsets.end);
    if (!anchor || !focus) continue;
    try {
      const slateRange = { anchor, focus };
      output.push({
        id: value.id,
        blockId,
        slateRange,
        range: ReactEditor.toDOMRange(slate as ReactEditor, slateRange),
      });
    } catch {
      /* Not mounted yet; retry after the editor renders. */
    }
  }
  return output;
}
