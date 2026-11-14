import type { YooEditor } from '@yoopta/editor';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { visibleArea } from './menu-placement';

export const TOUCH_DRAG_DELAY = 500;
export const TOUCH_DRAG_TOLERANCE = 8;

export function edgeScrollSpeed(y: number, top: number, bottom: number) {
  const edge = Math.min(64, (bottom - top) / 4);
  if (y < top + edge)
    return -18 * Math.min(1, Math.max(0, (top + edge - y) / edge));
  if (y > bottom - edge)
    return 18 * Math.min(1, Math.max(0, (y - bottom + edge) / edge));
  return 0;
}

type Preview = {
  left: number;
  top: number;
  width: number;
  line: number;
  label: string;
};

/** The upstream mouse sensor has no configurable touch delay. Touch uses a
 * non-passive move listener only after a deliberate hold; short swipes stay native. */
export function TouchBlockDrag({ editor }: { editor: YooEditor }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  useEffect(() => {
    let gesture: {
      id: string;
      touch: number;
      x: number;
      y: number;
      startX: number;
      startY: number;
      active: boolean;
      to: number | null;
    } | null = null;
    let timer = 0;
    let frame = 0;
    let suppressClick = false;
    let previousTime = 0;
    let touchTarget: HTMLElement | null = null;
    const block = (id: string) =>
      editor.refElement?.querySelector<HTMLElement>(
        `[data-block-dnd-id="${id}"]`
      );
    const handle = (target: EventTarget | null) => {
      const element =
        target instanceof Element
          ? target.closest<HTMLElement>('[data-block-target]')
          : null;
      const id = element?.dataset.blockTarget;
      return id &&
        !editor.readOnly &&
        editor.getEditorValue()[id] &&
        !editor.refElement?.classList.contains('cms-block-pick-mode')
        ? id
        : null;
    };
    const stop = () => {
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      if (gesture?.active) suppressClick = true;
      gesture = null;
      touchTarget?.removeEventListener('touchmove', detachedMove, true);
      touchTarget?.removeEventListener('touchend', detachedEnd, true);
      touchTarget?.removeEventListener('touchcancel', detachedCancel, true);
      touchTarget = null;
      document.body.classList.remove('cms-touch-block-dragging');
      setPreview(null);
    };
    const update = () => {
      const current = gesture;
      const root = editor.refElement;
      if (!current?.active || !root) return;
      const bounds = root.getBoundingClientRect();
      if (current.x < bounds.left - 100 || current.x > bounds.right + 40) {
        current.to = null;
        setPreview(null);
        return;
      }
      const others = Object.values(editor.getEditorValue())
        .sort((a, b) => a.meta.order - b.meta.order)
        .filter((item) => item.id !== current.id);
      let to = others.length;
      let line =
        block(others.at(-1)?.id ?? current.id)?.getBoundingClientRect()
          .bottom ?? bounds.bottom;
      for (const [index, item] of others.entries()) {
        const rect = block(item.id)?.getBoundingClientRect();
        if (rect && current.y < rect.top + rect.height / 2) {
          to = index;
          line = rect.top;
          break;
        }
      }
      current.to = to;
      const view = visibleArea();
      setPreview({
        left: bounds.left,
        width: bounds.width,
        line: Math.max(view.top + 2, Math.min(line, view.bottom - 3)),
        top: Math.max(view.top + 8, Math.min(current.y + 16, view.bottom - 52)),
        label: `移動第 ${(editor.getEditorValue()[current.id]?.meta.order ?? 0) + 1} 個區塊`,
      });
    };
    const tick = (time: number) => {
      if (!gesture?.active) return;
      const view = visibleArea();
      let delta =
        edgeScrollSpeed(gesture.y, view.top, view.bottom) *
        Math.min(2, (time - previousTime) / 16);
      previousTime = time;
      for (
        let parent = editor.refElement?.parentElement;
        parent && delta;
        parent = parent.parentElement
      ) {
        if (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY)) continue;
        const before = parent.scrollTop;
        parent.scrollTop += delta;
        delta -= parent.scrollTop - before;
      }
      if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
      update();
      frame = requestAnimationFrame(tick);
    };
    const start = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        stop();
        return;
      }
      const id = handle(event.target);
      if (!id) return;
      stop();
      suppressClick = false;
      touchTarget = (event.target as Element).closest<HTMLElement>(
        '[data-block-target]'
      );
      // FloatingBlockActions can unmount the handle when its block scrolls
      // off screen. The ongoing touch still targets that detached element.
      touchTarget?.addEventListener('touchmove', detachedMove, {
        capture: true,
        passive: false,
      });
      touchTarget?.addEventListener('touchend', detachedEnd, {
        capture: true,
        passive: false,
      });
      touchTarget?.addEventListener('touchcancel', detachedCancel, true);
      const point = event.touches[0];
      gesture = {
        id,
        touch: point.identifier,
        x: point.clientX,
        y: point.clientY,
        startX: point.clientX,
        startY: point.clientY,
        active: false,
        to: null,
      };
      timer = window.setTimeout(() => {
        if (!gesture || editor.readOnly || !block(id)) {
          stop();
          return;
        }
        gesture.active = true;
        getSelection()?.removeAllRanges();
        document.body.classList.add('cms-touch-block-dragging');
        update();
        previousTime = performance.now();
        frame = requestAnimationFrame(tick);
      }, TOUCH_DRAG_DELAY);
    };
    const move = (event: TouchEvent) => {
      if (!gesture) return;
      if (event.touches.length !== 1) {
        stop();
        return;
      }
      const point = [...event.touches].find(
        (point) => point.identifier === gesture?.touch
      );
      if (!point) {
        stop();
        return;
      }
      gesture.x = point.clientX;
      gesture.y = point.clientY;
      if (!gesture.active) {
        if (
          Math.hypot(gesture.x - gesture.startX, gesture.y - gesture.startY) >
          TOUCH_DRAG_TOLERANCE
        )
          stop();
        return;
      }
      if (event.cancelable) event.preventDefault();
      update();
    };
    const end = (event: TouchEvent) => {
      if (
        !gesture ||
        ![...event.changedTouches].some(
          (point) => point.identifier === gesture?.touch
        )
      )
        return;
      const { active, id, to } = gesture;
      if (active && event.cancelable) event.preventDefault();
      stop();
      if (
        active &&
        to !== null &&
        !editor.readOnly &&
        editor.getEditorValue()[id] &&
        editor.getEditorValue()[id].meta.order !== to
      ) {
        editor.batchOperations(() => editor.moveBlock(id, to));
        editor.setPath({ current: to, selected: null });
      }
    };
    const pointer = (event: PointerEvent) => {
      // Bypass only the upstream touch activator; mouse/keyboard DnD stays native.
      if (event.pointerType === 'touch' && handle(event.target))
        event.stopPropagation();
      else if (!gesture) suppressClick = false;
    };
    const detachedMove = (event: TouchEvent) => {
      if (touchTarget && !touchTarget.isConnected) move(event);
    };
    const detachedEnd = (event: TouchEvent) => {
      if (touchTarget && !touchTarget.isConnected) end(event);
    };
    const detachedCancel = () => {
      if (touchTarget && !touchTarget.isConnected) stop();
    };
    const click = (event: MouseEvent) => {
      if (!suppressClick) return;
      suppressClick = false;
      if (!handle(event.target) || event.detail === 0) return;
      event.preventDefault();
      event.stopPropagation();
    };
    const context = (event: Event) => {
      if (gesture) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const scroll = () => {
      if (gesture && !gesture.active) stop();
    };
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && gesture) {
        event.preventDefault();
        stop();
      }
    };
    document.addEventListener('pointerdown', pointer, true);
    document.addEventListener('touchstart', start, {
      capture: true,
      passive: true,
    });
    document.addEventListener('touchmove', move, {
      capture: true,
      passive: false,
    });
    document.addEventListener('touchend', end, {
      capture: true,
      passive: false,
    });
    document.addEventListener('touchcancel', stop, true);
    document.addEventListener('click', click, true);
    document.addEventListener('contextmenu', context, true);
    document.addEventListener('scroll', scroll, true);
    document.addEventListener('keydown', key, true);
    document.addEventListener('visibilitychange', stop);
    window.addEventListener('blur', stop);
    window.addEventListener('resize', stop);
    editor.on('change', stop);
    return () => {
      stop();
      document.removeEventListener('pointerdown', pointer, true);
      document.removeEventListener('touchstart', start, true);
      document.removeEventListener('touchmove', move, true);
      document.removeEventListener('touchend', end, true);
      document.removeEventListener('touchcancel', stop, true);
      document.removeEventListener('click', click, true);
      document.removeEventListener('contextmenu', context, true);
      document.removeEventListener('scroll', scroll, true);
      document.removeEventListener('keydown', key, true);
      document.removeEventListener('visibilitychange', stop);
      window.removeEventListener('blur', stop);
      window.removeEventListener('resize', stop);
      editor.off('change', stop);
    };
  }, [editor, editor.readOnly]);
  return (
    preview &&
    createPortal(
      <>
        <div
          className="cms-touch-drag-line"
          style={{
            left: preview.left,
            top: preview.line,
            width: preview.width,
          }}
        />
        <div
          className="cms-touch-drag-preview"
          role="status"
          style={{ left: preview.left, top: preview.top }}
        >
          {preview.label} · 放開以移動
        </div>
      </>,
      document.body
    )
  );
}
