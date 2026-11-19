import type { YooEditor } from '@yoopta/editor';
import { flushSync } from 'react-dom';
import {
  Editor as SlateEditor,
  Range as SlateRange,
  Transforms as SlateTransforms,
} from 'slate';
import { ReactEditor } from 'slate-react';

/**
 * Enter makes a new line, but Yoopta only renders and focuses it a moment
 * later: keys typed before then land on the old line (in every browser),
 * and in Chromium the late focus can fail outright. Right after Yoopta has
 * handled the Enter (still in the same event), render the new line at once
 * and put the caret at its start, so the very next key goes there. A
 * frame-based check follows in case the line was not ready.
 */
/**
 * Chromium puts the caret inside a link when clicking at the end of a line
 * that ends with one; Enter there adds line breaks inside the paragraph
 * instead of a new line. At the very end of a link, Enter first steps out
 * of it, as typing would.
 */
export function leaveLinkEnd(editor: YooEditor) {
  const order = editor.path.current;
  const block =
    typeof order === 'number'
      ? Object.values(editor.getEditorValue()).find(
          (item) => item.meta.order === order
        )
      : undefined;
  const slate = block ? editor.blockEditorsMap[block.id] : undefined;
  const selection = slate?.selection;
  if (!slate || !selection || !SlateRange.isCollapsed(selection)) return;
  const link = SlateEditor.above(slate, {
    at: selection.anchor,
    match: (node) => (node as { type?: string }).type === 'link',
  });
  if (!link || !SlateEditor.isEnd(slate, selection.anchor, link[1])) return;
  const after = SlateEditor.after(slate, link[1]);
  if (after) SlateTransforms.select(slate, after);
}

/**
 * Puts the caret at the start of a block's editor at once: in Slate, and on
 * the page after rendering, before the next key arrives (Chromium otherwise
 * types where it was). Throws when the block is not on the page yet.
 */
export function caretAtStart(
  editor: YooEditor,
  slate: SlateEditor,
  order: number
) {
  SlateTransforms.select(slate, SlateEditor.start(slate, []));
  ReactEditor.focus(slate as ReactEditor);
  editor.setPath({ current: order });
  flushSync(() => {});
  if (!slate.selection) return;
  const range = ReactEditor.toDOMRange(slate as ReactEditor, slate.selection);
  // That change sends "selection changed" notices; Slate would read them
  // late, after a key typed in between, and move the caret back. They only
  // repeat what Slate already has (keys typed meanwhile update Slate
  // directly): drop them for a moment.
  const drop = (event: Event) => event.stopImmediatePropagation();
  window.addEventListener('selectionchange', drop, { capture: true });
  setTimeout(
    () =>
      window.removeEventListener('selectionchange', drop, {
        capture: true,
      }),
    50
  );
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/** The line the caret was just moved into, per editor (see below). */
const followed = new WeakMap<YooEditor, { id: string; at: number }>();
/**
 * Yoopta focuses the new line itself a moment after Enter, at its start.
 * When the caret was already moved there (and keys may have been typed),
 * that late call would pull the caret back to the start: skip it.
 */
function skipLateFocus(editor: YooEditor) {
  if ((editor as { __followsNewLine?: boolean }).__followsNewLine) return;
  (editor as { __followsNewLine?: boolean }).__followsNewLine = true;
  const original = editor.focusBlock.bind(editor);
  editor.focusBlock = ((id: string, options?: Record<string, unknown>) => {
    const last = followed.get(editor);
    if (last && last.id === id && performance.now() - last.at < 500) {
      const element = document.querySelector(
        `[data-yoopta-block-id="${CSS.escape(id)}"]`
      );
      const node = window.getSelection()?.anchorNode;
      const caret =
        node?.nodeType === 1 ? (node as Element) : node?.parentElement;
      if (element?.contains(caret ?? null)) return;
    }
    return original(id, options as never);
  }) as typeof editor.focusBlock;
}

/** Plain text blocks; toggles, callouts and columns handle Enter themselves. */
const FOLLOWS_ENTER = new Set([
  'Paragraph',
  'HeadingOne',
  'HeadingTwo',
  'HeadingThree',
  'BulletedList',
  'NumberedList',
  'TodoList',
  'Blockquote',
]);

export function followNewLine(editor: YooEditor) {
  const from = editor.path.current;
  const current =
    typeof from === 'number'
      ? Object.values(editor.getEditorValue()).find(
          (item) => item.meta.order === from
        )
      : undefined;
  if (!current || !FOLLOWS_ENTER.has(current.type)) return;
  // A line inside a toggle, callout or column is not a top-level line.
  const node = window.getSelection()?.anchorNode;
  const caretElement =
    node?.nodeType === 1 ? (node as Element) : node?.parentElement;
  if (
    caretElement?.closest(
      '[data-knowledge="toggle"], [data-knowledge="callout"], [data-knowledge="columns"]'
    )
  )
    return;
  skipLateFocus(editor);
  const before = new Set(Object.keys(editor.getEditorValue()));
  const added = () => {
    const blocks = Object.values(editor.getEditorValue()).filter(
      (block) => !before.has(block.id)
    );
    // Only a single line added right after the current one (a new
    // paragraph, a split line, a new list item).
    return blocks.length === 1 &&
      typeof from === 'number' &&
      blocks[0].meta.order === from + 1
      ? blocks[0]
      : undefined;
  };
  const follow = () => {
    const block = added();
    if (!block) return true;
    const element = document.querySelector(
      `[data-yoopta-block-id="${CSS.escape(block.id)}"]`
    );
    if (!element) return false;
    const node = window.getSelection()?.anchorNode;
    const caret =
      node?.nodeType === 1 ? (node as Element) : node?.parentElement;
    if (!element.contains(caret ?? null)) {
      // Not Yoopta's focusBlock: a frame later it copies the editor's caret
      // onto the page, which pulls it back before a key typed in between.
      // Slate draws the caret itself when it renders.
      const slate = editor.blockEditorsMap[block.id];
      if (!slate) return true;
      try {
        // The old line (the first half of a split) keeps its own caret and
        // would put the page's caret back there when it re-renders.
        const previous = Object.values(editor.getEditorValue()).find(
          (item) => item.meta.order === from
        );
        const old = previous ? editor.blockEditorsMap[previous.id] : undefined;
        if (old?.selection) SlateTransforms.deselect(old);
        caretAtStart(editor, slate, block.meta.order);
      } catch {
        return false;
      }
    }
    // The caret is in the new line now: Yoopta's own late focus of it is
    // no longer needed.
    followed.set(editor, { id: block.id, at: performance.now() });
    return true;
  };
  // Enter becomes a new line either on the key press (checked once the
  // editor has handled it) or, in some browsers, on the "insert paragraph"
  // input that follows it: check right after each, before the next key.
  let done = false;
  const attempt = () => {
    if (done || !added()) return;
    done = true;
    try {
      flushSync(() => {});
    } catch {
      /* Already rendering: the frame check below takes over. */
    }
    if (follow()) return;
    let tries = 0;
    const retry = () => {
      if (!follow() && tries++ < 10) requestAnimationFrame(retry);
    };
    requestAnimationFrame(retry);
  };
  const onInput = () => queueMicrotask(attempt);
  // The key press itself, once the editor (deeper in the page) has handled
  // it: a document listener in the bubble phase runs after it.
  document.addEventListener('keydown', onInput, { once: true });
  document.addEventListener('beforeinput', onInput);
  document.addEventListener('input', onInput);
  queueMicrotask(attempt);
  setTimeout(() => {
    document.removeEventListener('keydown', onInput);
    document.removeEventListener('beforeinput', onInput);
    document.removeEventListener('input', onInput);
    attempt();
  }, 0);
}
