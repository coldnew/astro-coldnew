import { useEffect } from 'react';
import { visibleArea } from './menu-placement';

/** Measure the cursor line in a wrapping textarea, including its scroll offset. */
function textareaCaretRect(input: HTMLTextAreaElement): DOMRect {
  const box = input.getBoundingClientRect();
  const style = getComputedStyle(input);
  const mirror = document.createElement('div');
  Object.assign(mirror.style, {
    position: 'fixed',
    visibility: 'hidden',
    pointerEvents: 'none',
    boxSizing: style.boxSizing,
    width: `${box.width}px`,
    padding: style.padding,
    border: style.border,
    fontFamily: style.fontFamily,
    fontSize: style.fontSize,
    fontWeight: style.fontWeight,
    fontStyle: style.fontStyle,
    lineHeight: style.lineHeight,
    letterSpacing: style.letterSpacing,
    textIndent: style.textIndent,
    tabSize: style.tabSize,
    whiteSpace: 'pre-wrap',
    overflowWrap: 'break-word',
  });
  mirror.textContent = input.value.slice(0, input.selectionStart ?? 0);
  const marker = document.createElement('span');
  marker.textContent = '\u200b';
  mirror.append(marker);
  document.body.append(mirror);
  const offset =
    marker.getBoundingClientRect().top - mirror.getBoundingClientRect().top;
  mirror.remove();
  const lineHeight =
    Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize);
  return new DOMRect(
    box.left,
    box.top + offset - input.scrollTop,
    0,
    lineHeight
  );
}

/** Scroll only an active, collapsed caret, never a reading or formatting selection. */
export function KeyboardViewport({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !window.visualViewport) return;
    const viewport = window.visualViewport;
    const spacer = document.createElement('div');
    spacer.setAttribute('aria-hidden', 'true');
    spacer.dataset.keyboardSpacer = '';
    document.body.append(spacer);
    // Where a fixed `bottom: 0` really sits: with the keyboard up iOS shrinks innerHeight but
    // still lays fixed elements out against the taller viewport (Carryseed, 2026-12-24).
    const probe = document.createElement('div');
    probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, {
      position: 'fixed',
      bottom: '0',
      left: '0',
      width: '0',
      height: '0',
      pointerEvents: 'none',
    });
    document.body.append(probe);
    let frame = 0;
    let composing = false;
    const root = document.documentElement.style;
    let keyboardUp = false;
    // iOS moves the visible area down under the keyboard; the sticky top bar follows it via --keyboard-top.
    const follow = () => {
      const keyboard =
        matchMedia('(pointer: coarse)').matches &&
        viewport.scale === 1 &&
        innerHeight - viewport.height > 100;
      // The keyboard went down (✓ or a tap outside): the toolbar's ＋ panel, which
      // belongs to typing, closes with it instead of floating over the page.
      if (keyboardUp && !keyboard)
        for (const panel of document.querySelectorAll(
          '.cms-mobile-edit-actions details[open]'
        ))
          panel.removeAttribute('open');
      keyboardUp = keyboard;
      root.setProperty(
        '--keyboard-top',
        `${keyboard ? Math.max(0, viewport.offsetTop) : 0}px`
      );
      // How far the keyboard reaches up from the bottom (bottom-anchored notices sit above it).
      root.setProperty(
        '--keyboard-bottom',
        `${keyboard ? Math.max(0, probe.getBoundingClientRect().bottom - viewport.height) : 0}px`
      );
    };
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
        } else if (active instanceof HTMLTextAreaElement) {
          if (active.selectionStart !== active.selectionEnd) return;
          rect = textareaCaretRect(active);
        } else if (active instanceof HTMLInputElement) {
          if (active.selectionStart !== active.selectionEnd) return;
          rect = active.getBoundingClientRect();
        }
        if (!rect) return;
        const view = visibleArea();
        // The phone writing bar (cms-ios.css) covers the bottom of the visible area.
        const bar = document.querySelector('.cms-mobile-edit-actions');
        const covered =
          bar && getComputedStyle(bar).position === 'fixed'
            ? bar.getBoundingClientRect().height
            : 0;
        const bottom = view.bottom - covered - 16;
        let delta =
          rect.bottom > bottom
            ? rect.bottom - bottom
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
    viewport.addEventListener('resize', follow);
    viewport.addEventListener('scroll', follow);
    reveal();
    follow();
    return () => {
      cancelAnimationFrame(frame);
      spacer.remove();
      probe.remove();
      document.removeEventListener('input', reveal);
      document.removeEventListener('focusin', reveal);
      document.removeEventListener('compositionstart', start);
      document.removeEventListener('compositionend', end);
      viewport.removeEventListener('resize', reveal);
      viewport.removeEventListener('resize', follow);
      viewport.removeEventListener('scroll', follow);
      root.removeProperty('--keyboard-top');
      root.removeProperty('--keyboard-bottom');
    };
  }, [enabled]);
  return null;
}
