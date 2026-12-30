import type { YooEditor } from '@yoopta/editor';
import {
  createEditor,
  Editor,
  Node,
  Path,
  type Point,
  Range,
  Element as SlateElement,
  type Range as SlateRange,
  Transforms,
} from 'slate';
import { ReactEditor } from 'slate-react';
import { isNoteColor } from '../../lib/note-colors';
import { type ColorMarkName, rangeColor, setColor } from './text-format';

export type ColorPart = {
  blockId: string;
  type: string;
  order: number;
  slate: ReactEditor;
  range: SlateRange;
  children: string;
};
export type ColorSelection = {
  parts: ColorPart[];
  text: string;
  backward: boolean;
};
type Capture = ({ ok: true } & ColorSelection) | { ok: false; reason: string };
const TEXT_BLOCKS = new Set([
  'Paragraph',
  'HeadingOne',
  'HeadingTwo',
  'HeadingThree',
  'BulletedList',
  'NumberedList',
  'TodoList',
  'Blockquote',
  'KnowledgeCallout',
]);
const unsafe = (): Capture => ({
  ok: false,
  reason: '選取包含圖片、程式碼或原始碼等無法調色的區塊，請分開選取文字。',
});
const blockIdAt = (node: globalThis.Node) =>
  (node instanceof Element ? node : node.parentElement)?.closest<HTMLElement>(
    '[data-yoopta-block-id]'
  )?.dataset.yooptaBlockId;

/** DOM endpoints are mapped separately into each Slate editor; offsets alone are not identities. */
export function captureColorSelection(
  editor: YooEditor,
  selection = window.getSelection()
): Capture {
  if (
    document.activeElement instanceof HTMLElement &&
    document.activeElement.closest(
      'input,textarea,[data-custom-editor],.cm-editor'
    )
  )
    return { ok: false, reason: '請先在正文選取可編輯的文字。' };
  if (!selection?.rangeCount || selection.isCollapsed || editor.readOnly)
    return { ok: false, reason: '請先選取可編輯的文字。' };
  const dom = selection.getRangeAt(0);
  const firstId = blockIdAt(dom.startContainer),
    lastId = blockIdAt(dom.endContainer);
  if (
    !firstId ||
    !lastId ||
    !editor.refElement?.contains(dom.startContainer) ||
    !editor.refElement.contains(dom.endContainer)
  )
    return unsafe();
  const blocks = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const first = blocks.findIndex((block) => block.id === firstId),
    last = blocks.findIndex((block) => block.id === lastId);
  if (first < 0 || last < first) return unsafe();
  const selected = blocks.slice(first, last + 1);
  if (
    selected.some(
      (block) =>
        !TEXT_BLOCKS.has(block.type) &&
        !(first === last && block.type === 'KnowledgeToggle')
    )
  )
    return unsafe();
  const a = editor.blockEditorsMap[firstId] as ReactEditor | undefined,
    b = editor.blockEditorsMap[lastId] as ReactEditor | undefined;
  if (!a || !b) return unsafe();
  const start = ReactEditor.toSlatePoint(
    a,
    [dom.startContainer, dom.startOffset],
    { exactMatch: true, suppressThrow: true }
  );
  const end = ReactEditor.toSlatePoint(b, [dom.endContainer, dom.endOffset], {
    exactMatch: true,
    suppressThrow: true,
  });
  if (!start || !end) return unsafe();
  try {
    const parts: ColorPart[] = selected.map((block, index) => {
      const slate = editor.blockEditorsMap[block.id] as ReactEditor;
      if (!slate) throw new Error('Missing block');
      const range = {
        anchor: index === 0 ? start : Editor.start(slate, []),
        focus: index === selected.length - 1 ? end : Editor.end(slate, []),
      };
      if (
        Range.isBackward(range) ||
        [
          ...Editor.nodes(slate, {
            at: range,
            match: (node) => SlateElement.isElement(node) && slate.isVoid(node),
          }),
        ].length
      )
        throw new Error('Unsupported inline content');
      return {
        blockId: block.id,
        type: block.type,
        order: block.meta.order,
        slate,
        range: structuredClone(range),
        children: JSON.stringify(slate.children),
      };
    });
    const text = parts
      .map((part) => Editor.string(part.slate, part.range))
      .join('\n');
    if (!text.trim()) return unsafe();
    return {
      ok: true,
      parts,
      text,
      backward:
        selection.anchorNode !== dom.startContainer ||
        selection.anchorOffset !== dom.startOffset,
    };
  } catch {
    return unsafe();
  }
}

export function selectionColorValue(
  parts: ColorPart[],
  mark: ColorMarkName
): string | null {
  const values = new Set(
    parts
      .filter((part) => !Range.isCollapsed(part.range))
      .map((part) => rangeColor(part.slate, part.range, mark))
  );
  return values.size === 1 ? ([...values][0] ?? null) : values.size ? null : '';
}

/** Prepare every block before mutating any live editor. */
export function prepareSelectionColor(
  parts: ColorPart[],
  mark: ColorMarkName,
  value: string
) {
  if (value && !isNoteColor(value)) throw new Error('不支援這個顏色。');
  return parts.map((part) => {
    if (JSON.stringify(part.slate.children) !== part.children)
      throw new Error('原文已變更，請重新選取。');
    const copy = createEditor();
    copy.children = structuredClone(part.slate.children);
    copy.isInline = (node) => part.slate.isInline(node);
    copy.isVoid = (node) => part.slate.isVoid(node);
    const offsetOf = (point: Point) => {
      let offset = 0;
      for (const [leaf, path] of Node.texts(part.slate)) {
        if (
          Path.equals(path, point.path) &&
          point.offset >= 0 &&
          point.offset <= leaf.text.length
        )
          return offset + point.offset;
        offset += leaf.text.length;
      }
      throw new Error('選取範圍已失效。');
    };
    const anchor = offsetOf(part.range.anchor),
      focus = offsetOf(part.range.focus);
    setColor(copy, part.range, mark, value);
    if (Node.string(copy) !== Node.string(part.slate))
      throw new Error('格式操作不能改變原文。');
    const pointAt = (offset: number): Point => {
      let at = 0;
      for (const [leaf, path] of Node.texts(copy)) {
        if (offset <= at + leaf.text.length)
          return { path, offset: offset - at };
        at += leaf.text.length;
      }
      throw new Error('選取範圍已失效。');
    };
    const range = { anchor: pointAt(anchor), focus: pointAt(focus) };
    return {
      part,
      operations: [...copy.operations].filter(
        (operation) => operation.type !== 'set_selection'
      ),
      range,
    };
  });
}

/** One history entry for all selected blocks; unaffected block instances stay intact. */
export function applySelectionColor(
  editor: YooEditor,
  parts: ColorPart[],
  mark: ColorMarkName,
  value: string
): ColorPart[] {
  if (editor.readOnly || !parts.length) throw new Error('此文件目前不能修改。');
  const ordered = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const start = ordered.findIndex((block) => block.id === parts[0].blockId);
  const last = ordered.findIndex(
    (block) => block.id === parts[parts.length - 1].blockId
  );
  if (
    start < 0 ||
    last < start ||
    last - start + 1 !== parts.length ||
    parts.some((part, index) => ordered[start + index]?.id !== part.blockId)
  )
    throw new Error('選取範圍的位置已變更，請重新選取。');
  for (const part of parts) {
    const block = editor.getEditorValue()[part.blockId];
    if (
      !block ||
      (!TEXT_BLOCKS.has(block.type) &&
        !(parts.length === 1 && block.type === 'KnowledgeToggle')) ||
      block.type !== part.type ||
      block.meta.order !== part.order ||
      editor.blockEditorsMap[part.blockId] !== part.slate
    )
      throw new Error('選取範圍的位置已變更，請重新選取。');
  }
  const plans = prepareSelectionColor(parts, mark, value);
  if (!plans.some((plan) => plan.operations.length)) return parts;
  const originals = parts.map((part) => structuredClone(part.slate.children));
  let failure: unknown;
  editor.withoutSavingHistory(() => {
    try {
      for (const { part, operations } of plans)
        Editor.withoutNormalizing(part.slate, () => {
          for (const operation of operations) part.slate.apply(operation);
        });
    } catch (error) {
      failure = error;
      // The content model and history have not been committed yet.
      for (const [index, part] of parts.entries()) {
        part.slate.children = originals[index];
        part.slate.onChange();
      }
    }
  });
  if (failure)
    throw new Error('無法安全套用顏色，已保留原文；請重新選取。', {
      cause: failure,
    });
  type Op = Parameters<YooEditor['applyTransforms']>[0][number];
  const history: Op[] = plans
    .filter((plan) => plan.operations.length)
    .map(({ part, operations }) => ({
      type: 'set_slate',
      blockId: part.blockId,
      slate: part.slate,
      properties: {
        slateOps: operations,
        selectionBefore: null,
      },
    }));
  const values: Op[] = parts.map((part) => ({
    type: 'set_block_value',
    id: part.blockId,
    value: part.slate.children as Extract<
      Op,
      { type: 'set_block_value' }
    >['value'],
  }));
  // `api` registers the already-applied Slate operations. Value operations sync
  // every changed block before the single change notification; they are not history.
  editor.applyTransforms([...history, ...values], {
    source: 'api',
    validatePaths: false,
  });
  return plans.map(({ part, range }) => ({ ...part, range }));
}

export function restoreColorSelection(
  editor: YooEditor,
  parts: ColorPart[],
  backward: boolean,
  isCurrent = () => true
) {
  if (
    editor.readOnly ||
    !parts.length ||
    parts.some((part) => editor.blockEditorsMap[part.blockId] !== part.slate)
  )
    return;
  const first = parts[0],
    last = parts[parts.length - 1];
  ReactEditor.focus(first.slate);
  Transforms.select(first.slate, first.range);
  const paint = () => {
    if (
      !isCurrent() ||
      editor.readOnly ||
      parts.some((part) => editor.blockEditorsMap[part.blockId] !== part.slate)
    )
      return;
    try {
      const start = ReactEditor.toDOMRange(first.slate, first.range),
        end = ReactEditor.toDOMRange(last.slate, last.range);
      window
        .getSelection()
        ?.setBaseAndExtent(
          backward ? end.endContainer : start.startContainer,
          backward ? end.endOffset : start.startOffset,
          backward ? start.startContainer : end.endContainer,
          backward ? start.startOffset : end.endOffset
        );
    } catch {
      // A source refresh may replace the DOM before the scheduled restoration.
    }
  };
  // Slate first synchronizes the focused host; the native cross-block range is
  // restored afterwards without moving keyboard focus away from the text.
  if (parts.length > 1) {
    requestAnimationFrame(paint);
    keepCrossSelection(paint);
  } else paint();
}

/**
 * CI-FLAKY03: a block that re-renders soon after (the save's answer) can make
 * Slate drop the native cross-block range. For a moment, a selection that
 * empties without the person touching anything is painted again.
 */
function keepCrossSelection(paint: () => void, ms = 1500) {
  const stop = () => {
    clearTimeout(timer);
    document.removeEventListener('selectionchange', check);
    for (const type of ['pointerdown', 'keydown'])
      document.removeEventListener(type, stop, true);
  };
  const check = () => {
    const selection = window.getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) paint();
  };
  const timer = setTimeout(stop, ms);
  document.addEventListener('selectionchange', check);
  for (const type of ['pointerdown', 'keydown'])
    document.addEventListener(type, stop, true);
}
