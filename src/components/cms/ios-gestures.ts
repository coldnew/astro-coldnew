/**
 * iPhone gestures that need no app state: pull a bottom sheet down to close
 * it, and (in the home-screen app, where iOS has no back swipe) swipe in from
 * the left edge to open the pages list, like Notes' back to the folder.
 * Returns a cleanup function.
 */

/** Bottom sheets on a phone (see cms-ios.css). */
const SHEETS = [
  '.cms-page-settings:popover-open',
  '.cms-compact-note-actions[open] .cms-compact-note-panel',
  ".cms-context-menu[aria-label='工作區操作']",
  '.cms-workspace-menu[open] > div',
].join(', ');
/** Fields that raise the keyboard; checkboxes and the like do not. */
const TYPING =
  'textarea, [contenteditable="true"], input:not([type="checkbox"], [type="radio"], [type="range"], [type="color"], [type="button"], [type="submit"])';
const CLOSE_AFTER = 80;
/** A flick (px/ms) closes from a shorter pull, as iOS sheets do. */
const FLICK = 0.5;
const EDGE = 24;

/** Pull distance that counts as "close", or 0 while it is something else. */
export function sheetPull(dx: number, dy: number) {
  return dy > 0 && dy > Math.abs(dx) * 1.2 ? dy : 0;
}

/** Release decision: a long pull, or a short fast flick downward. */
export function sheetCloses(pull: number, ms: number) {
  return pull > CLOSE_AFTER || (pull > 24 && pull / Math.max(ms, 1) > FLICK);
}

/** True when a swipe that started at the left edge reads as "back". */
export function isEdgeBack(startX: number, dx: number, dy: number) {
  return startX <= EDGE && dx > 70 && Math.abs(dy) < dx * 0.6;
}

function closeSheet(sheet: HTMLElement) {
  if (sheet.matches(':popover-open')) return sheet.hidePopover();
  const details = sheet.closest('details[open]');
  if (details instanceof HTMLDetailsElement) {
    details.open = false;
    return;
  }
  // Context menus close on Escape.
  sheet.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })
  );
}

export function installIosGestures() {
  if (!matchMedia('(pointer: coarse) and (max-width: 640px)').matches)
    return () => {};
  const standalone =
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let start:
    | { x: number; y: number; t: number; sheet?: HTMLElement }
    | undefined;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  const onStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    const target = event.target as Element | null;
    if (event.touches.length !== 1 || !touch || !target) return;
    const sheet = target.closest<HTMLElement>(SHEETS) ?? undefined;
    // Only from the top of the sheet's scroll, not from a field, and not
    // while typing in one (the keyboard is up, as in Ben Journal's sheet).
    if (
      sheet &&
      (sheet.scrollTop > 0 ||
        target.closest('input, textarea, select, [contenteditable="true"]') ||
        sheet.querySelector(`:is(${TYPING}):focus`))
    ) {
      start = undefined;
      return;
    }
    start = { x: touch.clientX, y: touch.clientY, t: event.timeStamp, sheet };
  };
  const onMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!start?.sheet || !touch) return;
    const pull = sheetPull(touch.clientX - start.x, touch.clientY - start.y);
    start.sheet.style.transition = 'none';
    start.sheet.style.transform = pull ? `translateY(${pull}px)` : '';
  };
  const onEnd = (event: TouchEvent) => {
    const touch = event.changedTouches[0];
    const begun = start;
    start = undefined;
    if (!begun || !touch) return;
    const dx = touch.clientX - begun.x;
    const dy = touch.clientY - begun.y;
    if (begun.sheet) {
      const sheet = begun.sheet;
      const pull = sheetPull(dx, dy);
      // Reduced motion: no slide-off or spring-back, just the end state.
      sheet.style.transition = still()
        ? 'none'
        : 'transform .2s cubic-bezier(.32, .72, 0, 1)'; // settles without overshoot
      if (sheetCloses(pull, event.timeStamp - begun.t)) {
        if (still()) {
          closeSheet(sheet);
          sheet.style.transform = '';
          return;
        }
        sheet.style.transform = 'translateY(100%)';
        window.setTimeout(() => {
          closeSheet(sheet);
          sheet.style.transform = '';
          sheet.style.transition = '';
        }, 180);
      } else sheet.style.transform = '';
      return;
    }
    if (standalone && isEdgeBack(begun.x, dx, dy))
      document
        .querySelector<HTMLButtonElement>(
          '.cms-sidebar-toggle[aria-expanded="false"]'
        )
        ?.click();
  };

  const onCancel = () => {
    if (start?.sheet) start.sheet.style.transform = '';
    start = undefined;
  };

  const options = { passive: true, capture: true } as const;
  document.addEventListener('touchstart', onStart, options);
  document.addEventListener('touchmove', onMove, options);
  document.addEventListener('touchend', onEnd, options);
  document.addEventListener('touchcancel', onCancel, options);
  return () => {
    document.removeEventListener('touchstart', onStart, options);
    document.removeEventListener('touchmove', onMove, options);
    document.removeEventListener('touchend', onEnd, options);
    document.removeEventListener('touchcancel', onCancel, options);
  };
}
