import type { YooEditor } from '@yoopta/editor';
import { Editor, Node, type Point, Range, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import { uniqueId } from './browser-utils';
import { COMPONENTS } from './component-registry';

export const ATOMIC_BLOCKS = new Set([
  'Image',
  'ImageGallery',
  'ImageCarousel',
  'Code',
  'KnowledgeSource',
  'XPostCard',
  'XPostGrid',
  'VideoEmbed',
  'FinanceView',
  'Divider',
  'Table',
  ...COMPONENTS.map((spec) => spec.block),
]);
const isReadOnly = (editor: YooEditor) =>
  editor.readOnly || Boolean(editor.refElement?.closest('fieldset[disabled]'));
const selectionOrigins = new WeakMap<YooEditor, { id: string; point: Point }>();
const ordered = (editor: YooEditor) =>
  Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );

type DomPoint = { node: globalThis.Node; offset: number };
function pointAt(x: number, y: number): DomPoint | undefined {
  const documentWithCaret = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => { offsetNode: globalThis.Node; offset: number } | null;
    caretRangeFromPoint?: (x: number, y: number) => globalThis.Range | null;
  };
  const position = documentWithCaret.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = documentWithCaret.caretRangeFromPoint?.(x, y);
  if (range) return { node: range.startContainer, offset: range.startOffset };
}

/** Yoopta's default drag promotes partial text ranges to whole blocks. */
export function beginEditorTextDrag(
  event: {
    button: number;
    ctrlKey: boolean;
    metaKey: boolean;
    shiftKey: boolean;
    target: EventTarget | null;
    clientX: number;
    clientY: number;
    stopPropagation: () => void;
  },
  editor: YooEditor,
  pointerType = 'mouse'
) {
  const target = event.target instanceof Element ? event.target : null;
  if (
    event.button !== 0 ||
    event.ctrlKey ||
    event.metaKey ||
    event.shiftKey ||
    isReadOnly(editor) ||
    !target?.closest('.yoopta-slate') ||
    target.closest('input,textarea,button,select,[contenteditable="false"]')
  )
    return;
  // iOS may synthesize mouse events after a finger/Pencil gesture. Leave the
  // native range alone; only stop Yoopta's outer desktop drag handling.
  if (pointerType === 'touch' || pointerType === 'pen') {
    event.stopPropagation();
    return;
  }
  const id = target.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset
    .yooptaBlockId;
  const block = id ? editor.getEditorValue()[id] : undefined;
  const anchor = pointAt(event.clientX, event.clientY);
  if (
    !block ||
    ATOMIC_BLOCKS.has(block.type) ||
    !anchor ||
    !editor.refElement?.contains(anchor.node)
  )
    return;
  // Keep native editing-host selection, and prevent Yoopta's whole-block drag handler.
  event.stopPropagation();
  editor.setPath({ current: block.meta.order, selected: null });
  let end = anchor,
    crossed = false;
  const paint = () => {
    if (anchor.node.isConnected && end.node.isConnected)
      window
        .getSelection()
        ?.setBaseAndExtent(anchor.node, anchor.offset, end.node, end.offset);
  };
  const move = (next: MouseEvent) => {
    const point = pointAt(next.clientX, next.clientY);
    if (!point || !editor.refElement?.contains(point.node)) return;
    const element =
      point.node instanceof Element ? point.node : point.node.parentElement;
    const nextId = element?.closest<HTMLElement>('[data-yoopta-block-id]')
      ?.dataset.yooptaBlockId;
    const nextBlock = nextId ? editor.getEditorValue()[nextId] : undefined;
    if (!nextBlock || ATOMIC_BLOCKS.has(nextBlock.type)) return;
    if (
      nextId !== id ||
      point.node !== anchor.node ||
      point.offset !== anchor.offset
    )
      crossed = true;
    if (crossed) {
      next.preventDefault();
      end = point;
      paint();
    }
  };
  const up = () => {
    document.removeEventListener('mousemove', move, true);
    document.removeEventListener('mouseup', up, true);
    window.removeEventListener('blur', up);
    if (crossed) {
      paint();
      requestAnimationFrame(paint);
    }
  };
  document.addEventListener('mousemove', move, true);
  document.addEventListener('mouseup', up, true);
  window.addEventListener('blur', up, { once: true });
}

export function selectEditorBlock(
  editor: YooEditor,
  id: string,
  extend = false
) {
  const block = editor.getEditorValue()[id];
  if (!block || isReadOnly(editor)) return;
  if (!editor.path.selected?.length) {
    const current = ordered(editor).find(
      (item) => item.meta.order === editor.path.current
    );
    const slate = current ? editor.blockEditorsMap[current.id] : undefined;
    if (current && slate?.selection)
      selectionOrigins.set(editor, {
        id: current.id,
        point: structuredClone(slate.selection.focus),
      });
  }
  const anchor =
    editor.path.selected?.[0] ?? editor.path.current ?? block.meta.order;
  const selected = extend
    ? ordered(editor)
        .filter(
          (item) =>
            item.meta.order >= Math.min(anchor, block.meta.order) &&
            item.meta.order <= Math.max(anchor, block.meta.order)
        )
        .map((item) => item.meta.order)
    : [block.meta.order];
  window.getSelection()?.removeAllRanges();
  editor.setPath({ current: block.meta.order, selected, source: 'keyboard' });
}

export function clearEditorBlockSelection(editor: YooEditor) {
  const origin = selectionOrigins.get(editor);
  selectionOrigins.delete(editor);
  const current = editor.path.current ?? 0;
  editor.setPath({ current: editor.path.current, selected: null });
  if (origin && editor.getEditorValue()[origin.id])
    editor.focusBlock(origin.id, {
      focusAt: origin.point,
      waitExecution: false,
    });
  else focusNear(editor, current);
}

function focusNear(editor: YooEditor, order: number, atEnd = false) {
  const blocks = ordered(editor);
  const editable = blocks.filter((block) => !ATOMIC_BLOCKS.has(block.type));
  const target =
    editable.find((block) => block.meta.order >= order) ?? editable.at(-1);
  if (target) {
    const slate = editor.blockEditorsMap[target.id];
    let focusAt: Point | undefined;
    try {
      if (slate)
        focusAt = atEnd ? Editor.end(slate, []) : Editor.start(slate, []);
    } catch {
      /* Let Yoopta choose a point. */
    }
    editor.focusBlock(target.id, { focusAt, waitExecution: true });
  } else if (editor.refElement) {
    editor.refElement.tabIndex = -1;
    editor.refElement.focus({ preventScroll: true });
  }
}

export function deleteEditorBlocks(editor: YooEditor, ids: string[]) {
  if (isReadOnly(editor)) return;
  const blocks = ordered(editor).filter((block) => ids.includes(block.id));
  if (!blocks.length) return;
  const at = blocks[0].meta.order;
  selectionOrigins.delete(editor);
  const all = blocks.length === Object.keys(editor.getEditorValue()).length;
  editor.batchOperations(() => {
    for (const block of [...blocks].reverse())
      editor.deleteBlock({ blockId: block.id, focus: false });
    if (all) editor.insertBlock('Paragraph', { at: 0, focus: false });
  });
  editor.setPath({ current: null, selected: null });
  requestAnimationFrame(() => focusNear(editor, at));
}

export function deleteEditorImage(
  editor: YooEditor,
  blockId: string,
  imageId: string
) {
  if (isReadOnly(editor)) return;
  const block = editor.getEditorValue()[blockId];
  if (!block) return;
  if (block.type === 'ImageCarousel') {
    const slate = editor.blockEditorsMap[blockId];
    const root = slate?.children[0] as any;
    const index = root?.children.findIndex(
      (image: any) => image.id === imageId
    );
    if (index === undefined || index < 0) return;
    if (root.children.length === 1) deleteEditorBlocks(editor, [blockId]);
    else Transforms.removeNodes(slate, { at: [0, index] });
    return;
  }
  if (block.type !== 'ImageGallery') {
    if (block.type === 'Image') deleteEditorBlocks(editor, [blockId]);
    return;
  }
  const slate = editor.blockEditorsMap[blockId];
  if (!slate) return;
  const root = slate.children[0] as any;
  const cellIndex = root.children.findIndex((cell: any) =>
    cell.children.some((image: any) => image.id === imageId)
  );
  if (cellIndex < 0) return;
  const cell = root.children[cellIndex];
  const count = root.children.reduce(
    (total: number, cell: any) => total + cell.children.length,
    0
  );
  if (count === 1) {
    deleteEditorBlocks(editor, [blockId]);
    return;
  }
  const imageIndex = cell.children.findIndex(
    (image: any) => image.id === imageId
  );
  Editor.withoutNormalizing(slate, () => {
    Transforms.removeNodes(slate, {
      at:
        cell.children.length === 1
          ? [0, cellIndex]
          : [0, cellIndex, imageIndex],
    });
  });
}

/** Preserve partially selected first/last blocks instead of deleting their unselected text. */
function deleteCrossBlockText(editor: YooEditor) {
  const selection = window.getSelection();
  if (!selection?.rangeCount || selection.isCollapsed) return false;
  const dom = selection.getRangeAt(0);
  const element = (node: globalThis.Node) =>
    node instanceof Element ? node : node.parentElement;
  const firstId = element(dom.startContainer)?.closest<HTMLElement>(
    '[data-yoopta-block-id]'
  )?.dataset.yooptaBlockId;
  const lastId = element(dom.endContainer)?.closest<HTMLElement>(
    '[data-yoopta-block-id]'
  )?.dataset.yooptaBlockId;
  if (!firstId || !lastId || firstId === lastId) return false;
  const value = editor.getEditorValue(),
    first = value[firstId],
    last = value[lastId];
  const a = editor.blockEditorsMap[firstId],
    b = editor.blockEditorsMap[lastId];
  if (
    !first ||
    !last ||
    !a ||
    !b ||
    ATOMIC_BLOCKS.has(first.type) ||
    ATOMIC_BLOCKS.has(last.type)
  )
    return false;
  const start = ReactEditor.toSlatePoint(
    a,
    [dom.startContainer, dom.startOffset],
    { exactMatch: false, suppressThrow: true }
  );
  const end = ReactEditor.toSlatePoint(b, [dom.endContainer, dom.endOffset], {
    exactMatch: false,
    suppressThrow: true,
  });
  if (!start || !end) return false;
  const prefix = Editor.fragment(a, {
    anchor: Editor.start(a, []),
    focus: start,
  }) as any[];
  const suffix = Editor.fragment(b, {
    anchor: end,
    focus: Editor.end(b, []),
  }) as any[];
  const inline = (nodes: any[]) =>
    nodes.length === 1 &&
    nodes[0].children.every(
      (node: any) => 'text' in node || node.props?.nodeType === 'inline'
    );
  const merge = inline(prefix) && inline(suffix);
  const removed = ordered(editor).filter(
    (block) =>
      block.meta.order >= first.meta.order &&
      block.meta.order <= last.meta.order
  );
  const nextId = uniqueId();
  editor.batchOperations(() => {
    for (const block of removed.reverse())
      editor.deleteBlock({ blockId: block.id, focus: false });
    editor.insertBlock(first.type, {
      at: first.meta.order,
      focus: false,
      blockData: {
        id: nextId,
        meta: first.meta,
        value: merge
          ? [
              {
                ...prefix[0],
                children: [...prefix[0].children, ...suffix[0].children],
              },
            ]
          : prefix,
      },
    });
    if (!merge)
      editor.insertBlock(last.type, {
        at: first.meta.order + 1,
        focus: false,
        blockData: { id: uniqueId(), meta: last.meta, value: suffix },
      });
  });
  editor.setPath({ current: first.meta.order, selected: null });
  window.getSelection()?.removeAllRanges();
  requestAnimationFrame(() => {
    // Slate normalizes adjacent leaves, so compute the retained text boundary afresh.
    const slate = editor.blockEditorsMap[nextId];
    if (!slate) return;
    const length = prefix.map((node) => Node.string(node)).join('').length;
    const point =
      Editor.after(slate, Editor.start(slate, []), {
        distance: length,
        unit: 'offset',
      }) ?? Editor.start(slate, []);
    editor.focusBlock(nextId, { focusAt: point, waitExecution: true });
  });
  return true;
}

export function handleEditorDelete(
  event: {
    key: string;
    metaKey: boolean;
    ctrlKey: boolean;
    altKey: boolean;
    nativeEvent?: { isComposing?: boolean };
    target: EventTarget | null;
    preventDefault: () => void;
    stopPropagation: () => void;
  },
  editor: YooEditor
) {
  if (!['Backspace', 'Delete'].includes(event.key)) return false;
  const target = event.target instanceof Element ? event.target : null;
  if (
    target?.closest(
      'input,textarea,select,.cm-editor,[role="dialog"],dialog[open]'
    )
  ) {
    // Native field deletion must never reach Yoopta's document-wide block handler.
    event.stopPropagation();
    return false;
  }
  if (event.nativeEvent?.isComposing) {
    event.stopPropagation();
    return false;
  }
  if (isReadOnly(editor) || event.metaKey || event.ctrlKey || event.altKey)
    return false;
  const handled = () => {
    event.preventDefault();
    event.stopPropagation();
    return true;
  };
  const selected = editor.path.selected;
  if (selected?.length) {
    const ids = ordered(editor)
      .filter((block) => selected.includes(block.meta.order))
      .map((block) => block.id);
    deleteEditorBlocks(editor, ids);
    return handled();
  }
  if (deleteCrossBlockText(editor)) return handled();
  const id = target?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset
    .yooptaBlockId;
  const block = id ? editor.getEditorValue()[id] : undefined;
  const slate = id ? editor.blockEditorsMap[id] : undefined;
  if (
    !block ||
    !slate?.selection ||
    !Range.isCollapsed(slate.selection) ||
    ATOMIC_BLOCKS.has(block.type)
  )
    return false;
  const backwards = event.key === 'Backspace';
  const point = slate.selection.anchor;
  if (
    !(backwards
      ? Editor.isStart(slate, point, [])
      : Editor.isEnd(slate, point, []))
  )
    return false;
  const blocks = ordered(editor),
    index = blocks.findIndex((item) => item.id === id);
  const adjacent = blocks[index + (backwards ? -1 : 1)];
  if (!adjacent || !ATOMIC_BLOCKS.has(adjacent.type)) return false;
  selectEditorBlock(editor, adjacent.id);
  return handled();
}
