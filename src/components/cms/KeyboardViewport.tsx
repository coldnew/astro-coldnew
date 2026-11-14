import { useEffect } from 'react';
import { visibleArea } from './menu-placement';

/** Scroll only an active, collapsed caret, never a reading or formatting selection. */
export function KeyboardViewport({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const spacer = document.createElement('div');
    spacer.setAttribute('aria-hidden', 'true');
    spacer.dataset.keyboardSpacer = '';
    document.body.append(spacer);
    let frame = 0;
    let composing = false;
    const reveal = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const inset = Math.max(0, innerHeight - viewport.height);
        const keyboard =
          matchMedia('(pointer: coarse)').matches &&
          viewport.scale === 1 &&
          inset > 100;
        spacer.style.height = keyboard ? `${inset}px` : '0px';
        if (!keyboard || composing) return;
        const active = document.activeElement;
        if (
          !(active instanceof HTMLElement) ||
          !active.closest('.cms-shell') ||
          active.closest('[role="dialog"], dialog, .cms-context-menu')
        )
          return;
        const selection = getSelection();
        let rect: DOMRect | undefined;
        if (
          active.isContentEditable &&
          selection?.rangeCount &&
          selection.isCollapsed &&
          active.contains(selection.anchorNode)
        ) {
          const range = selection.getRangeAt(0);
          rect = range.getClientRects()[0];
          // WebKit can report no rectangle for an empty paragraph.
          if (!rect?.height) rect = active.getBoundingClientRect();
        } else if (
          active instanceof HTMLInputElement ||
          active instanceof HTMLTextAreaElement
        ) {
          if (active.selectionStart !== active.selectionEnd) return;
          rect = active.getBoundingClientRect();
        }
        if (!rect) return;
        const view = visibleArea();
        let delta =
          rect.bottom > view.bottom - 16
            ? rect.bottom - view.bottom + 16
            : rect.top < view.top + 16
              ? rect.top - view.top - 16
              : 0;
        if (!delta) return;
        // Nested source/code editors may scroll before the document does.
        for (
          let parent = active.parentElement;
          parent && delta;
          parent = parent.parentElement
        ) {
          if (!/(auto|scroll)/.test(getComputedStyle(parent).overflowY))
            continue;
          const before = parent.scrollTop;
          parent.scrollTop += delta;
          delta -= parent.scrollTop - before;
        }
        if (delta) window.scrollBy({ top: delta, behavior: 'instant' });
      });
    };
    const start = () => {
      composing = true;
    };
    const end = () => {
      composing = false;
      reveal();
    };
    document.addEventListener('input', reveal);
    document.addEventListener('focusin', reveal);
    document.addEventListener('compositionstart', start);
    document.addEventListener('compositionend', end);
    viewport.addEventListener('resize', reveal);
    reveal();
    return () => {
      cancelAnimationFrame(frame);
      spacer.remove();
      document.removeEventListener('input', reveal);
      document.removeEventListener('focusin', reveal);
      document.removeEventListener('compositionstart', start);
      document.removeEventListener('compositionend', end);
      viewport.removeEventListener('resize', reveal);
    };
  }, [enabled]);
  return null;
}
