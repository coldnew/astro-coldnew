import type { YooEditor } from '@yoopta/editor';
import { Node, type Point, Transforms } from 'slate';
import { ReactEditor } from 'slate-react';
import { refreshedBlocks, refreshedOffset } from './refresh-position';
import type { SourceEditorHandle } from './source-editor';

const ordered = (editor: YooEditor) =>
  Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
type TextControl = HTMLInputElement | HTMLTextAreaElement;
const textControl = (element: Element | null): element is TextControl =>
  (element instanceof HTMLTextAreaElement ||
    element instanceof HTMLInputElement) &&
  element.selectionStart !== null;
const textOffset = (editor: ReactEditor, point: Point) => {
  let offset = 0;
  for (const [leaf, path] of Node.texts(editor)) {
    if (path.join() === point.path.join()) return offset + point.offset;
    offset += leaf.text.length;
  }
  return offset;
};
const pointAt = (editor: ReactEditor, offset: number): Point | undefined => {
  let last: Point | undefined;
  for (const [leaf, path] of Node.texts(editor)) {
    last = { path, offset: leaf.text.length };
    if (offset <= leaf.text.length)
      return { path, offset: Math.max(0, offset) };
    offset -= leaf.text.length;
  }
  return last;
};

/** Capture immediately before applying a verified remote source, not before its HTTP read. */
export function captureRefreshView(
  editor: YooEditor,
  source: () => SourceEditorHandle | null,
  sourceMode: boolean
) {
  const before = ordered(editor);
  const oldScrollY = window.scrollY;
  const oldScrollX = window.scrollX;
  const active = document.activeElement;
  // The source editor stays mounted while hidden; only the visible editor counts.
  const sourceView = sourceMode ? source()?.captureView?.() : undefined;
  const blockElement = (element: Element | null) =>
    element?.closest<HTMLElement>('[data-yoopta-block-id]');
  const blockIndex = (element: Element | null) =>
    before.findIndex(
      (block) => block.id === blockElement(element)?.dataset.yooptaBlockId
    );
  const elements = [
    ...(editor.refElement?.querySelectorAll<HTMLElement>(
      '[data-yoopta-block-id]'
    ) ?? []),
  ];
  const visible = elements.find((element) => {
    const rect = element.getBoundingClientRect();
    return rect.bottom > 80 && rect.top < window.innerHeight;
  });
  const scrollAnchor = visible
    ? { index: blockIndex(visible), top: visible.getBoundingClientRect().top }
    : undefined;
  const control = textControl(active)
    ? {
        element: active,
        index: blockIndex(active),
        slot: [
          ...(blockElement(active)?.querySelectorAll('input,textarea') ?? []),
        ].indexOf(active),
        value: active.value,
        start: active.selectionStart ?? 0,
        end: active.selectionEnd ?? 0,
        direction: active.selectionDirection ?? 'none',
        top: active.scrollTop,
        left: active.scrollLeft,
      }
    : undefined;
  const selection = window.getSelection();
  const capturePoint = (node: globalThis.Node | null, offset: number) => {
    const element = node instanceof Element ? node : node?.parentElement;
    const index = blockIndex(element ?? null);
    const slate = editor.blockEditorsMap[before[index]?.id];
    if (!node || !slate) return;
    try {
      const point = ReactEditor.toSlatePoint(slate, [node, offset], {
        exactMatch: false,
        suppressThrow: true,
      });
      if (point)
        return {
          index,
          offset: textOffset(slate, point),
          text: Node.string(slate),
        };
    } catch {
      // An embedded control or a removed DOM leaf may have no Slate position.
    }
  };
  const anchor =
    !sourceMode && !control && selection
      ? capturePoint(selection.anchorNode, selection.anchorOffset)
      : undefined;
  const focus =
    anchor && selection
      ? capturePoint(selection.focusNode, selection.focusOffset)
      : undefined;

  return (isCurrent: () => boolean) => {
    let frame = 0;
    let attempts = 0;
    let restored = false;
    let cancelled = false;
    const cancel = () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
        window.removeEventListener(event, cancel, true);
    };
    for (const event of ['pointerdown', 'keydown', 'wheel', 'touchstart'])
      window.addEventListener(event, cancel, true);
    const step = () => {
      if (cancelled || !isCurrent()) return cancel();
      const after = ordered(editor);
      const mapping = refreshedBlocks(before, after);
      const target = (index: number) => {
        const direct = mapping.get(index);
        if (direct !== undefined) return after[direct];
        for (let distance = 1; distance < before.length; distance++) {
          const next =
            mapping.get(index + distance) ?? mapping.get(index - distance);
          if (next !== undefined) return after[next];
        }
        return after[Math.min(Math.max(0, index), after.length - 1)];
      };
      const elementFor = (index: number) => {
        const block = target(index);
        return block
          ? editor.refElement?.querySelector<HTMLElement>(
              `[data-yoopta-block-id="${CSS.escape(block.id)}"]`
            )
          : undefined;
      };
      let ready = true;
      if (sourceView) {
        const handle = source();
        ready = Boolean(handle?.isConnected);
        if (ready) handle?.restoreView?.(sourceView);
      } else if (control) {
        const element =
          control.index < 0
            ? control.element
            : elementFor(control.index)?.querySelectorAll('input,textarea')[
                control.slot
              ];
        if (
          textControl(element ?? null) &&
          element?.tagName === control.element.tagName
        ) {
          const field = element as TextControl;
          field.focus({ preventScroll: true });
          field.setSelectionRange(
            refreshedOffset(control.value, field.value, control.start),
            refreshedOffset(control.value, field.value, control.end),
            control.direction
          );
          field.scrollTop = control.top;
          field.scrollLeft = control.left;
        } else ready = !target(control.index);
      } else if (anchor && focus) {
        const anchorBlock = target(anchor.index);
        const focusBlock = target(focus.index);
        const a = anchorBlock && editor.blockEditorsMap[anchorBlock.id];
        const f = focusBlock && editor.blockEditorsMap[focusBlock.id];
        if (a && f) {
          try {
            const start = pointAt(
              a,
              refreshedOffset(anchor.text, Node.string(a), anchor.offset)
            );
            const end = pointAt(
              f,
              refreshedOffset(focus.text, Node.string(f), focus.offset)
            );
            if (start && end) {
              editor.setPath({
                current: anchorBlock.meta.order,
                selected: null,
              });
              if (a === f) Transforms.select(a, { anchor: start, focus: end });
              ReactEditor.toDOMNode(a, a).focus({ preventScroll: true });
              const [an, ao] = ReactEditor.toDOMPoint(a, start);
              const [fn, fo] = ReactEditor.toDOMPoint(f, end);
              window.getSelection()?.setBaseAndExtent(an, ao, fn, fo);
            }
          } catch {
            ready = false;
          }
        } else ready = !anchorBlock || !focusBlock;
      }
      const anchorElement = scrollAnchor && elementFor(scrollAnchor.index);
      if (sourceView?.caretTop !== undefined) {
        const current = source()?.captureView?.();
        if (current?.caretTop !== undefined)
          window.scrollBy(0, current.caretTop - sourceView.caretTop);
      } else if (scrollAnchor && anchorElement)
        window.scrollBy(
          0,
          anchorElement.getBoundingClientRect().top - scrollAnchor.top
        );
      else window.scrollTo(oldScrollX, oldScrollY);
      attempts++;
      if (
        (ready && restored && attempts >= (sourceView ? 6 : 2)) ||
        attempts >= 16
      )
        return cancel();
      restored = ready;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return cancel;
  };
}
