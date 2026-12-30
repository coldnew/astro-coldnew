import type { YooEditor } from '@yoopta/editor';
import {
  Editor,
  type Point,
  type PointRef,
  type Range as SlateRange,
  Transforms,
} from 'slate';
import { ReactEditor } from 'slate-react';
import { isMarkActive, type Mark, toggleMark } from './text-format';

/**
 * Text selection across blocks.
 *
 * Every Yoopta block is its own contenteditable, and Chromium and WebKit
 * keep a selection the user makes inside the host it started in, so a drag,
 * Shift+click or Shift+arrow could never leave one paragraph. While a
 * selection spans blocks the editor root becomes the single editing host
 * (`contenteditable` on the root), which lets the browser select freely.
 * Nothing is allowed to edit that host natively: deleting, typing over,
 * pasting and formatting are done here through Yoopta and Slate, and any
 * other input is refused. A selection that falls back inside one block (an
 * arrow key, a click) hands the caret back to that block's editor.
 */

const BLOCK = '[data-yoopta-block-id]';
/** Blocks whose text merges as paragraphs do when a selection is deleted. */
const MERGEABLE = new Set([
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
const MARK_KEYS: Record<string, Mark> = {
  b: 'bold',
  i: 'italic',
  u: 'underline',
  e: 'code',
};

const blockOf = (node: Node | null | undefined) =>
  (node instanceof Element ? node : node?.parentElement)?.closest<HTMLElement>(
    BLOCK
  ) ?? null;

/** A text position: the DOM node and offset a selection end can use. */
type DomPoint = { node: Node; offset: number };

const textNodes = (block: Element) => {
  const nodes: Text[] = [];
  for (const leaf of block.querySelectorAll('[data-slate-string]')) {
    const walker = document.createTreeWalker(leaf, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode())
      nodes.push(node as Text);
  }
  return nodes;
};
const blockStart = (block: Element): DomPoint | undefined => {
  const first = textNodes(block)[0];
  return first && { node: first, offset: 0 };
};
const blockEnd = (block: Element): DomPoint | undefined => {
  const last = textNodes(block).at(-1);
  return last && { node: last, offset: last.length };
};

/** The caret position under a point, when it is in the editor's text. */
function caretAt(x: number, y: number): DomPoint | undefined {
  const doc = document as Document & {
    caretPositionFromPoint?: (
      x: number,
      y: number
    ) => { offsetNode: Node; offset: number } | null;
  };
  const position = doc.caretPositionFromPoint?.(x, y);
  if (position) return { node: position.offsetNode, offset: position.offset };
  const range = document.caretRangeFromPoint?.(x, y);
  return range
    ? { node: range.startContainer, offset: range.startOffset }
    : undefined;
}

const caretRect = (point: DomPoint) => {
  const range = document.createRange();
  range.setStart(point.node, point.offset);
  range.collapse(true);
  const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
  if (rect.height) return rect;
  // An empty line or a line edge has no rect; use its block's text line.
  const parent = point.node.parentElement?.getBoundingClientRect();
  return parent ?? rect;
};

/** The first or last line box of a block's text. */
function lineBox(block: Element, last: boolean) {
  const range = document.createRange();
  range.selectNodeContents(block);
  const rects = [...range.getClientRects()].filter((rect) => rect.height);
  return last ? rects.at(-1) : rects[0];
}

/**
 * Whether this browser keeps a selection across separate editing hosts
 * (Firefox does); others need the shared host.
 */
let crossHostSupport: boolean | undefined;
function selectsAcrossHosts() {
  if (crossHostSupport !== undefined) return crossHostSupport;
  const holder = document.createElement('div');
  holder.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
  holder.innerHTML =
    '<div contenteditable="true">one</div><div contenteditable="true">two</div>';
  // Selecting inside the probe moves focus into it; give focus back after
  // (a new page's title has just been focused when this first runs).
  const focused = document.activeElement;
  document.body.append(holder);
  const selection = getSelection();
  const saved = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
  const [a, b] = [...holder.children].map((element) => element.firstChild);
  let result = false;
  if (selection && a && b) {
    selection.setBaseAndExtent(a, 1, b, 2);
    result = selection.toString().replace(/\s+/g, '') === 'netw';
    selection.removeAllRanges();
    if (saved) selection.addRange(saved);
  }
  holder.remove();
  if (focused instanceof HTMLElement && focused !== document.activeElement)
    focused.focus({ preventScroll: true });
  crossHostSupport = result;
  return result;
}

export type CrossSelection = { dispose: () => void };

/** Turns cross-block text selection on for one editor root. */
export function installCrossSelection(editor: YooEditor): CrossSelection {
  const root = editor.refElement;
  if (!root) return { dispose: () => {} };
  let active = false;
  let dragging: HTMLElement | null = null;
  /** Formatting re-renders blocks; the selection is put back afterwards. */
  let holding = false;
  /** Where a drag's selection started, and where the pointer is now. */
  let dragAnchor: DomPoint | undefined;
  let dragFocus: DomPoint | undefined;
  let dragFrame = 0;
  const paintDrag = () => {
    if (!active || !dragAnchor || !dragFocus) return;
    if (!dragAnchor.node.isConnected || !dragFocus.node.isConnected) return;
    getSelection()?.setBaseAndExtent(
      dragAnchor.node,
      dragAnchor.offset,
      dragFocus.node,
      dragFocus.offset
    );
  };
  // Firefox selects across the blocks' own hosts; only editing is taken over.
  const nativeAcross = selectsAcrossHosts();

  const inRoot = (node: Node | null | undefined) =>
    Boolean(node && root.contains(node));
  const blocks = () => [...root.querySelectorAll<HTMLElement>(BLOCK)];
  /** The selection's two blocks when it spans more than one. */
  const spanning = () => {
    const selection = getSelection();
    if (!selection?.rangeCount || selection.isCollapsed) return;
    const from = blockOf(selection.anchorNode),
      to = blockOf(selection.focusNode);
    if (!from || !to || from === to || !inRoot(from) || !inRoot(to)) return;
    return { selection, from, to };
  };

  const enter = () => {
    if (active || editor.readOnly) return;
    active = true;
    if (!nativeAcross) {
      root.setAttribute('contenteditable', 'true');
      root.setAttribute('spellcheck', 'false');
      // WebKit reads editability from style; settle it before selecting.
      void root.isContentEditable;
      void root.offsetHeight;
    }
    root.dataset.crossSelection = '';
    document.documentElement.dataset.crossSelection = '';
  };
  /** Leaves cross mode; `refocus` hands the selection to its block editor. */
  const leave = (refocus: boolean) => {
    if (!active) return;
    active = false;
    const selection = getSelection();
    const kept =
      selection?.rangeCount && inRoot(selection.anchorNode)
        ? {
            anchor: {
              node: selection.anchorNode,
              offset: selection.anchorOffset,
            },
            focus: { node: selection.focusNode, offset: selection.focusOffset },
          }
        : undefined;
    root.removeAttribute('contenteditable');
    root.removeAttribute('spellcheck');
    delete root.dataset.crossSelection;
    delete document.documentElement.dataset.crossSelection;
    if (!refocus || !kept?.anchor.node || !kept.focus.node) return;
    const block = blockOf(kept.focus.node);
    const id = block?.dataset.yooptaBlockId;
    const slate = id && (editor.blockEditorsMap[id] as ReactEditor | undefined);
    if (!slate || blockOf(kept.anchor.node) !== block) return;
    const point = (at: { node: Node | null; offset: number }) =>
      at.node
        ? ReactEditor.toSlatePoint(slate, [at.node, at.offset], {
            exactMatch: false,
            suppressThrow: true,
          })
        : null;
    const anchor = point(kept.anchor),
      focus = point(kept.focus);
    if (!anchor || !focus) return;
    try {
      ReactEditor.focus(slate);
      Transforms.select(slate, { anchor, focus });
      editor.setPath({ current: editor.getEditorValue()[id]?.meta.order });
    } catch {
      /* The block went away; nothing to focus. */
    }
  };

  /**
   * Runs edits as one undo step. Yoopta records an entry per change and
   * cannot mix block and Slate operations in one batch, so the entries are
   * joined afterwards (undo applies an entry's inverses in reverse order).
   */
  const asOneUndo = (run: () => void) => {
    const undos = editor.historyStack.undos;
    const before = undos.length;
    run();
    const added = undos.splice(before);
    if (added.length)
      undos.push({
        operations: added.flatMap((entry) => entry.operations),
        path: added[0].path,
      });
  };

  /** The selected range as block endpoints and Slate points. */
  const capture = () => {
    const span = spanning();
    if (!span) return;
    const range = span.selection.getRangeAt(0);
    const all = blocks();
    const firstEl = blockOf(range.startContainer),
      lastEl = blockOf(range.endContainer);
    if (!firstEl || !lastEl) return;
    const first = all.indexOf(firstEl),
      last = all.indexOf(lastEl);
    if (first < 0 || last <= first) return;
    const end = (element: HTMLElement, dom: DomPoint, atStart: boolean) => {
      const id = element.dataset.yooptaBlockId ?? '';
      const slate = editor.blockEditorsMap[id] as ReactEditor | undefined;
      const block = editor.getEditorValue()[id];
      if (!slate || !block) return { id, type: block?.type };
      const point =
        ReactEditor.toSlatePoint(slate, [dom.node, dom.offset], {
          exactMatch: false,
          suppressThrow: true,
        }) ?? (atStart ? Editor.start(slate, []) : Editor.end(slate, []));
      return { id, type: block.type, slate, point };
    };
    return {
      first: end(
        firstEl,
        { node: range.startContainer, offset: range.startOffset },
        true
      ),
      last: end(
        lastEl,
        { node: range.endContainer, offset: range.endOffset },
        false
      ),
      middle: all
        .slice(first + 1, last)
        .map((element) => element.dataset.yooptaBlockId ?? '')
        .filter(Boolean),
    };
  };

  /**
   * Deletes the selected text as one undo step: the tail of the first
   * block, every block between and the head of the last, joining the last
   * block's remaining text onto the first. Leaves the caret at the join.
   */
  const deleteSelection = () => {
    const range = capture();
    if (!range || editor.readOnly) return;
    const { first, last, middle } = range;
    let caretRef: { id: string; slate: ReactEditor; ref: PointRef } | undefined;
    const join =
      first.slate &&
      last.slate &&
      last.point &&
      MERGEABLE.has(first.type ?? '') &&
      MERGEABLE.has(last.type ?? '');
    // The last block's remaining text, taken before anything changes.
    const tail =
      join && last.slate && last.point
        ? Editor.fragment(last.slate, {
            anchor: last.point,
            focus: Editor.end(last.slate, []),
          }).flatMap((node) => ('children' in node ? node.children : [node]))
        : [];
    // Whole blocks go last, so undo rebuilds them as they were (a merge
    // would leave the undo entry pointing at a replaced block editor).
    const gone = join ? [...middle, last.id] : middle;
    asOneUndo(() => {
      if (first.slate && first.point) {
        const slate = first.slate,
          point = first.point;
        // Follows the edits: the leaf the point was in can be deleted or
        // merged into its neighbour.
        const ref = Editor.pointRef(slate, point, { affinity: 'backward' });
        Transforms.delete(slate, {
          at: { anchor: point, focus: Editor.end(slate, []) },
        });
        if (join && tail.length)
          Transforms.insertNodes(slate, tail, { at: Editor.end(slate, []) });
        caretRef = { id: first.id, slate, ref };
      }
      if (!join && last.slate && last.point)
        Transforms.delete(last.slate, {
          at: { anchor: Editor.start(last.slate, []), focus: last.point },
        });
      if (gone.length)
        editor.batchOperations(() => {
          for (const id of [...gone].reverse())
            editor.deleteBlock({ blockId: id, focus: false });
        });
    });
    const point = caretRef?.ref.unref();
    const caret = caretRef && point && { ...caretRef, point };
    leave(false);
    getSelection()?.removeAllRanges();
    const target = caret;
    if (target) {
      const slate = editor.blockEditorsMap[target.id] as
        | ReactEditor
        | undefined;
      if (slate)
        try {
          Transforms.select(slate, target.point);
          ReactEditor.focus(slate);
          editor.setPath({
            current: editor.getEditorValue()[target.id]?.meta.order,
          });
        } catch {
          editor.focusBlock(target.id, { waitExecution: false });
        }
    }
    return caret?.id ?? first.id;
  };

  /** Applies or removes a mark on every selected block, keeping the selection. */
  const formatSelection = (mark: Mark) => {
    const range = capture();
    if (!range || editor.readOnly) return;
    type Part = { slate: ReactEditor; range: SlateRange };
    const parts: Part[] = [];
    const add = (id: string, from?: Point, to?: Point) => {
      const slate = editor.blockEditorsMap[id] as ReactEditor | undefined;
      if (!slate || !MERGEABLE.has(editor.getEditorValue()[id]?.type ?? ''))
        return;
      parts.push({
        slate,
        range: {
          anchor: from ?? Editor.start(slate, []),
          focus: to ?? Editor.end(slate, []),
        },
      });
    };
    add(range.first.id, range.first.point);
    for (const id of range.middle) add(id);
    add(range.last.id, undefined, range.last.point);
    if (!parts.length) return;
    const selection = getSelection();
    const first = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    const backward = Boolean(
      first &&
        (selection?.anchorNode !== first.startContainer ||
          selection?.anchorOffset !== first.startOffset)
    );
    // Toggle as one: on everywhere unless every part already has it.
    const allOn = parts.every(({ slate, range }) =>
      isMarkActive(slate, range, mark)
    );
    const refs = parts.map(({ slate, range }) =>
      Editor.rangeRef(slate, range, { affinity: 'inward' })
    );
    holding = true;
    asOneUndo(() => {
      for (const { slate, range } of parts)
        if (isMarkActive(slate, range, mark) === allOn)
          toggleMark(slate, range, mark);
    });
    const ranges = refs.map((ref) => ref.unref());
    // The new text renders after a frame or more; select it once it has.
    const restore = (tries: number) => {
      const start = ranges[0],
        end = ranges.at(-1);
      if (!start || !end) {
        holding = false;
        return;
      }
      try {
        const a = ReactEditor.toDOMRange(parts[0].slate, start),
          b = ReactEditor.toDOMRange(parts[parts.length - 1].slate, end);
        // A block editor that thinks it has focus writes its own one-block
        // selection back on every render (Firefox keeps the blocks' hosts).
        if (nativeAcross)
          for (const part of parts) ReactEditor.blur(part.slate);
        selectAcross(
          {
            node: backward ? b.endContainer : a.startContainer,
            offset: backward ? b.endOffset : a.startOffset,
          },
          {
            node: backward ? a.startContainer : b.endContainer,
            offset: backward ? a.startOffset : b.endOffset,
          }
        );
        // Let the selection's own change events pass before watching again.
        setTimeout(() => {
          holding = false;
        }, 100);
      } catch {
        if (tries > 0) requestAnimationFrame(() => restore(tries - 1));
        else holding = false;
      }
    };
    requestAnimationFrame(() => restore(10));
  };

  /** Moves the focus end of the selection into the next or previous block. */
  const extendAcross = (key: string) => {
    const selection = getSelection();
    if (!selection?.rangeCount || !selection.focusNode) return false;
    const from = blockOf(selection.focusNode);
    if (!from || !inRoot(from)) return false;
    const forward = key === 'ArrowRight' || key === 'ArrowDown';
    const vertical = key === 'ArrowUp' || key === 'ArrowDown';
    const focus = { node: selection.focusNode, offset: selection.focusOffset };
    // At the block edge in this direction?
    if (vertical) {
      const line = lineBox(from, forward);
      const caret = caretRect(focus);
      if (!line) return false;
      const onEdge = forward
        ? caret.bottom >= line.top + line.height / 2
        : caret.top <= line.bottom - line.height / 2;
      if (!onEdge) return false;
    } else {
      const edge = forward ? blockEnd(from) : blockStart(from);
      if (!edge) return false;
      const here = document.createRange();
      here.setStart(focus.node, focus.offset);
      const compared = here.comparePoint(edge.node, edge.offset);
      if (compared !== 0) return false;
    }
    const all = blocks();
    const index = all.indexOf(from);
    const step = forward ? 1 : -1;
    const x = caretRect(focus).left;
    let to: DomPoint | undefined;
    for (let i = index + step; i >= 0 && i < all.length && !to; i += step) {
      const block = all[i];
      if (!blockStart(block)) continue;
      const edge = forward ? blockStart(block) : blockEnd(block);
      if (!vertical) {
        to = edge;
        continue;
      }
      // Same column on the nearest line of that block.
      const line = lineBox(block, !forward);
      const hit = line && caretAt(x, line.top + line.height / 2);
      to =
        hit?.node.nodeType === Node.TEXT_NODE && blockOf(hit.node) === block
          ? hit
          : edge;
    }
    if (!to || !selection.anchorNode) return false;
    selectAcross(
      { node: selection.anchorNode, offset: selection.anchorOffset },
      to
    );
    return true;
  };

  /**
   * Moves the focus end one step inside its block, for browsers that do
   * not extend a selection across hosts themselves (Firefox). False at the
   * block's edge, where `extendAcross` takes over.
   */
  const extendWithin = (key: string) => {
    const selection = getSelection();
    const node = selection?.focusNode;
    if (!selection?.anchorNode || !node) return false;
    const block = blockOf(node);
    if (!block) return false;
    const anchor = {
      node: selection.anchorNode,
      offset: selection.anchorOffset,
    };
    const focus = { node, offset: selection.focusOffset };
    let to: DomPoint | undefined;
    if (key === 'ArrowLeft' || key === 'ArrowRight') {
      const texts = textNodes(block);
      const index = texts.indexOf(node as Text);
      if (index < 0) return false;
      const text = texts[index];
      if (key === 'ArrowRight')
        to =
          focus.offset < text.length
            ? { node: text, offset: focus.offset + 1 }
            : texts[index + 1] && { node: texts[index + 1], offset: 1 };
      else
        to =
          focus.offset > 0
            ? { node: text, offset: focus.offset - 1 }
            : texts[index - 1] && {
                node: texts[index - 1],
                offset: texts[index - 1].length - 1,
              };
    } else {
      const rect = caretRect(focus);
      const y =
        key === 'ArrowDown'
          ? rect.bottom + rect.height / 2
          : rect.top - rect.height / 2;
      const box = block.getBoundingClientRect();
      if (y < box.top || y > box.bottom) return false;
      const hit = caretAt(rect.left, y);
      to =
        hit?.node.nodeType === Node.TEXT_NODE && blockOf(hit.node) === block
          ? hit
          : undefined;
    }
    if (!to) return false;
    selectAcross(anchor, to);
    return true;
  };

  /**
   * Selects from `anchor` to `focus` across blocks. WebKit keeps a script's
   * selection inside the focused block's host, so the shared host takes
   * focus first.
   */
  const selectAcross = (anchor: DomPoint, focus: DomPoint) => {
    enter();
    if (!nativeAcross && document.activeElement !== root)
      root.focus({ preventScroll: true });
    getSelection()?.setBaseAndExtent(
      anchor.node,
      anchor.offset,
      focus.node,
      focus.offset
    );
  };

  /**
   * The pointer behind the next mouse events. Touch and Pencil send
   * compatibility mouse events afterwards; those are not a mouse drag, and
   * touch keeps its own block picking.
   */
  let pointerType = 'mouse';
  const onPointerDown = (event: PointerEvent) => {
    pointerType = event.pointerType || 'mouse';
  };
  const onMouseDown = (event: MouseEvent) => {
    if (pointerType !== 'mouse') return;
    // Outside the text (a color or comment button acting on the selection)
    // the selection decides: it ends cross mode only if it changes.
    if (event.button !== 0 || !inRoot(event.target as Node)) return;
    const target = event.target as Element;
    const block = blockOf(target);
    if (
      !block ||
      target.closest('[contenteditable="false"], button, input, textarea')
    ) {
      if (active) leave(false);
      return;
    }
    if (event.shiftKey && !editor.readOnly) {
      const selection = getSelection();
      const from = blockOf(selection?.anchorNode);
      const to = caretAt(event.clientX, event.clientY);
      if (
        selection?.anchorNode &&
        from &&
        from !== block &&
        inRoot(from) &&
        to &&
        blockOf(to.node) === block
      ) {
        // Extend the text selection from its anchor; upstream would select
        // whole blocks, and browsers differ on extending across hosts.
        event.preventDefault();
        event.stopPropagation();
        selectAcross(
          { node: selection.anchorNode, offset: selection.anchorOffset },
          to
        );
        return;
      }
    }
    if (active) leave(false);
    dragging = block;
    // The press point, not the selection: that may not have moved yet.
    const pressed = caretAt(event.clientX, event.clientY);
    dragAnchor =
      pressed && blockOf(pressed.node) === block ? pressed : undefined;
    dragFocus = undefined;
    document.documentElement.dataset.selectingDrag = '';
  };
  const onMouseMove = (event: MouseEvent) => {
    if (!dragging || !(event.buttons & 1)) return;
    if (!dragAnchor) {
      // No caret under the press: start from where the press put it.
      const selection = getSelection();
      if (selection?.anchorNode && inRoot(selection.anchorNode))
        dragAnchor = {
          node: selection.anchorNode,
          offset: selection.anchorOffset,
        };
    }
    if (!active) {
      // Leaving the block's height is leaving the block; a hit test could
      // land on the format toolbar floating over the next paragraph.
      const box = dragging.getBoundingClientRect();
      if (event.clientY < box.top || event.clientY > box.bottom) enter();
    }
    if (!active) return;
    // Upstream turns a drag over other blocks into a block selection.
    event.stopPropagation();
    // Browsers differ on dragging across blocks; the pointer decides.
    const all = blocks();
    const box = root.getBoundingClientRect();
    const hit = caretAt(event.clientX, event.clientY);
    dragFocus =
      event.clientY < box.top && all[0]
        ? blockStart(all[0])
        : event.clientY > box.bottom && all.length
          ? blockEnd(all[all.length - 1])
          : hit?.node.nodeType === Node.TEXT_NODE &&
              inRoot(hit.node) &&
              blockOf(hit.node)
            ? hit
            : dragFocus;
    cancelAnimationFrame(dragFrame);
    dragFrame = requestAnimationFrame(paintDrag);
  };
  const onMouseUp = () => {
    if (dragging && active) {
      cancelAnimationFrame(dragFrame);
      paintDrag();
      // The release can still move a native selection; keep the pointer's.
      requestAnimationFrame(paintDrag);
    }
    dragging = null;
    delete document.documentElement.dataset.selectingDrag;
    if (active && !spanning()) leave(true);
  };
  const onSelectionChange = () => {
    if (active && !dragging && !holding && !spanning()) leave(true);
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const arrow = event.key.startsWith('Arrow');
    if (!active) {
      if (
        arrow &&
        event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !event.isComposing &&
        !editor.readOnly &&
        inRoot(getSelection()?.focusNode) &&
        blockOf(getSelection()?.focusNode) &&
        extendAcross(event.key)
      ) {
        event.preventDefault();
        event.stopPropagation();
      }
      return;
    }
    // Keys for a button, field or dialog that has focus are theirs.
    if (!inRoot(event.target as Node)) return;
    const mod = event.metaKey || event.ctrlKey;
    if (arrow || event.key === 'Home' || event.key === 'End') {
      // The single host moves and extends natively across blocks; where the
      // blocks keep their hosts (Firefox), an edge is crossed here.
      event.stopPropagation();
      if (
        nativeAcross &&
        arrow &&
        event.shiftKey &&
        !mod &&
        !event.altKey &&
        (extendWithin(event.key) || extendAcross(event.key))
      )
        event.preventDefault();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      getSelection()?.collapseToEnd();
      return;
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      event.stopPropagation();
      deleteSelection();
      return;
    }
    if (mod) {
      const key = event.key.toLowerCase();
      const mark =
        key === 's' && event.shiftKey
          ? 'strike'
          : !event.shiftKey && MARK_KEYS[key];
      if (mark) {
        event.preventDefault();
        event.stopPropagation();
        formatSelection(mark);
      } else if (key === 'z') {
        event.preventDefault();
        event.stopPropagation();
        leave(false);
        getSelection()?.removeAllRanges();
        if (event.shiftKey) editor.redo();
        else editor.undo();
      } else if (key === 'y' && event.ctrlKey) {
        event.preventDefault();
        event.stopPropagation();
        leave(false);
        editor.redo();
      }
      // Copy, select all and app shortcuts keep their own handling.
      return;
    }
    if (event.key === 'Tab') return;
    // Typing over the selection deletes it first. The browser will not
    // move this key's own input to the block that receives the caret, so a
    // character is inserted here; an input method's composition starts in
    // that block by itself.
    if (event.key.length === 1 || event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      const id = deleteSelection();
      const slate = id && editor.blockEditorsMap[id];
      if (!slate) return;
      if (event.key === 'Enter') editor.splitBlock({ focus: true });
      else Transforms.insertText(slate, event.key);
      return;
    }
    if (event.key === 'Process' || event.keyCode === 229) deleteSelection();
  };
  /** Nothing edits the shared host natively. */
  const onBeforeInput = (event: InputEvent) => {
    if (!active) return;
    event.preventDefault();
    if (event.inputType === 'insertText' && event.data) {
      const data = event.data;
      const id = deleteSelection();
      const slate = id && editor.blockEditorsMap[id];
      if (slate) Transforms.insertText(slate, data);
    }
  };
  /** Puts the selected text on the clipboard; the blocks' own copy sees one block. */
  const copySelection = (event: ClipboardEvent) => {
    const selection = getSelection();
    const range = selection?.rangeCount ? selection.getRangeAt(0) : undefined;
    if (!range || !event.clipboardData) return false;
    event.preventDefault();
    event.stopPropagation();
    const holder = document.createElement('div');
    holder.append(range.cloneContents());
    event.clipboardData.setData('text/plain', selection?.toString() ?? '');
    event.clipboardData.setData('text/html', holder.innerHTML);
    return true;
  };
  const onCopy = (event: ClipboardEvent) => {
    if (active && inRoot(event.target as Node)) copySelection(event);
  };
  const onCut = (event: ClipboardEvent) => {
    if (active && inRoot(event.target as Node) && copySelection(event))
      deleteSelection();
  };
  const onPaste = (event: ClipboardEvent) => {
    if (!active || !event.clipboardData || !inRoot(event.target as Node))
      return;
    event.preventDefault();
    event.stopPropagation();
    const data = event.clipboardData;
    const id = deleteSelection();
    const slate = id && (editor.blockEditorsMap[id] as ReactEditor | undefined);
    if (slate) ReactEditor.insertData(slate, data);
  };
  const onDrop = (event: DragEvent) => {
    if (active) event.preventDefault();
  };

  document.addEventListener('pointerdown', onPointerDown, true);
  document.addEventListener('mousedown', onMouseDown, true);
  document.addEventListener('mousemove', onMouseMove, true);
  document.addEventListener('mouseup', onMouseUp, true);
  document.addEventListener('selectionchange', onSelectionChange);
  document.addEventListener('keydown', onKeyDown, true);
  root.addEventListener('beforeinput', onBeforeInput, true);
  document.addEventListener('copy', onCopy, true);
  document.addEventListener('cut', onCut, true);
  document.addEventListener('paste', onPaste, true);
  root.addEventListener('drop', onDrop, true);
  return {
    dispose: () => {
      leave(false);
      delete document.documentElement.dataset.selectingDrag;
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('mousedown', onMouseDown, true);
      document.removeEventListener('mousemove', onMouseMove, true);
      document.removeEventListener('mouseup', onMouseUp, true);
      document.removeEventListener('selectionchange', onSelectionChange);
      document.removeEventListener('keydown', onKeyDown, true);
      root.removeEventListener('beforeinput', onBeforeInput, true);
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCut, true);
      document.removeEventListener('paste', onPaste, true);
      root.removeEventListener('drop', onDrop, true);
    },
  };
}
