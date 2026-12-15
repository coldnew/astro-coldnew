import type { YooEditor } from '@yoopta/editor';
import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';

export const PICK_BLOCKS_EVENT = 'cms:pick-blocks';
export function beginBlockPicking(blockId: string, blockIds = [blockId]) {
  window.dispatchEvent(
    new CustomEvent(PICK_BLOCKS_EVENT, { detail: { blockId, blockIds } })
  );
}

/** Safari cannot select across blocks, so "select all" picks every block. */
export function pickAllBlocks(editor: YooEditor) {
  const ids = Object.values(editor.getEditorValue())
    .sort((a, b) => a.meta.order - b.meta.order)
    .map((block) => block.id);
  if (ids[0]) beginBlockPicking(ids[0], ids);
}

/** Explicit tap mode leaves ordinary text selection and scrolling to Safari. */
export function useTouchBlockSelection(editor: YooEditor) {
  const [ids, setIds] = useState<string[] | null>(null);
  const cancel = useCallback(() => setIds(null), []);
  useEffect(() => {
    const start = (event: Event) => {
      const { blockId: id, blockIds = [id] } = (
        event as CustomEvent<{ blockId: string; blockIds?: string[] }>
      ).detail;
      if (editor.readOnly || !editor.getEditorValue()[id]) return;
      (document.activeElement as HTMLElement | null)?.blur();
      getSelection()?.removeAllRanges();
      editor.setPath({ current: editor.path.current, selected: null });
      setIds(blockIds.filter((id) => editor.getEditorValue()[id]));
    };
    window.addEventListener(PICK_BLOCKS_EVENT, start);
    return () => window.removeEventListener(PICK_BLOCKS_EVENT, start);
  }, [editor]);
  useEffect(() => {
    if (ids === null) return;
    if (editor.readOnly) {
      cancel();
      return;
    }
    const root = editor.refElement;
    if (!root) return;
    root.classList.add('cms-block-pick-mode');
    const blocks = [
      ...root.querySelectorAll<HTMLElement>('[data-yoopta-block-id]'),
    ];
    for (const block of blocks)
      block.toggleAttribute(
        'data-cms-picked',
        ids.includes(block.dataset.yooptaBlockId ?? '')
      );
    const tap = (event: MouseEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      const id = target?.closest<HTMLElement>('[data-yoopta-block-id]')?.dataset
        .yooptaBlockId;
      if (!id || editor.readOnly) return;
      event.preventDefault();
      event.stopPropagation();
      setIds((current) =>
        current?.includes(id)
          ? current.filter((value) => value !== id)
          : [...(current ?? []), id]
      );
    };
    const pointer = (event: PointerEvent) => event.stopPropagation();
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        cancel();
        const id = ids[0];
        if (id && editor.getEditorValue()[id])
          editor.focusBlock(id, { waitExecution: false });
      }
    };
    const changed = () => {
      const value = editor.getEditorValue();
      setIds((current) => {
        if (current === null) return null;
        const remaining = current.filter((id) => value[id]);
        return remaining.length === current.length
          ? current
          : remaining.length
            ? remaining
            : null;
      });
    };
    root.addEventListener('click', tap, true);
    root.addEventListener('pointerdown', pointer, true);
    document.addEventListener('keydown', key, true);
    editor.on('change', changed);
    return () => {
      root.classList.remove('cms-block-pick-mode');
      for (const block of blocks) block.removeAttribute('data-cms-picked');
      root.removeEventListener('click', tap, true);
      root.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('keydown', key, true);
      editor.off('change', changed);
    };
  }, [editor, ids, cancel, editor.readOnly]);
  const ordered = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  return {
    ids: editor.readOnly ? null : ids,
    cancel,
    extend: () =>
      setIds((current) => {
        if (current === null) return null;
        const last = ordered.findLastIndex((block) =>
          current.includes(block.id)
        );
        const next = ordered[last + 1];
        return next ? [...current, next.id] : current;
      }),
    markers:
      !editor.readOnly &&
      ids !== null &&
      ordered.map((block, index) => {
        const element = editor.refElement?.querySelector(
          `[data-yoopta-block-id="${block.id}"]`
        );
        return element
          ? createPortal(
              <button
                type="button"
                className="cms-block-pick-toggle"
                aria-label={`選取第 ${index + 1} 個區塊`}
                aria-pressed={ids.includes(block.id)}
                onKeyDown={(event) => {
                  if (event.key === 'Escape') cancel();
                }}
              >
                {ids.includes(block.id) ? '✓' : '+'}
              </button>,
              element,
              block.id
            )
          : null;
      }),
  };
}

/** Move a selection one position while preserving its order and one undo batch. */
export function movePickedBlocks(
  editor: YooEditor,
  ids: string[],
  direction: -1 | 1
) {
  if (editor.readOnly) return;
  const blocks = Object.values(editor.getEditorValue()).sort(
    (a, b) => a.meta.order - b.meta.order
  );
  const chosen = blocks.filter((block) => ids.includes(block.id));
  if (
    !chosen.length ||
    (direction < 0
      ? chosen[0].meta.order === 0
      : chosen.at(-1)?.meta.order === blocks.length - 1)
  )
    return;
  editor.batchOperations(() => {
    for (const block of direction < 0 ? chosen : [...chosen].reverse()) {
      const current = editor.getEditorValue()[block.id];
      if (current) editor.moveBlock(block.id, current.meta.order + direction);
    }
  });
}
