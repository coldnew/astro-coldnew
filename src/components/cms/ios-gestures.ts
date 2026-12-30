/**
 * iPhone gestures that need no app state: pull a bottom sheet down to close
 * it, and (in the home-screen app, where iOS has no back swipe) swipe in from
 * the left edge to open the pages list, like Notes' back to the folder.
 * Returns a cleanup function.
 */

import { nativeApp } from './offline-photos';

/** Bottom sheets on a phone (see cms-ios.css). */
const SHEETS = [
  '.cms-page-settings:popover-open',
  '.cms-compact-note-actions[open] .cms-compact-note-panel',
  ".cms-context-menu[aria-label='工作區操作']",
  '.cms-workspace-menu[open] > div',
  '.fin-entry-sheet:popover-open',
  // 帳本's edit panels: forms that close on Escape (TransactionEditor, ScheduleEditor).
  'form.fin-dialog',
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

/** Release decision: a long pull, or a short pull still moving fast (px/ms). */
export function sheetCloses(pull: number, speed: number) {
  return pull > CLOSE_AFTER || (pull > 24 && speed > FLICK);
}

/** Speed of the last move; 0 once the finger has rested before release. */
export function releaseSpeed(
  last: { y: number; t: number; v: number },
  now: number
) {
  return now - last.t > 100 ? 0 : last.v;
}

/** True when a swipe that started at the left edge reads as "back". */
export function isEdgeBack(startX: number, dx: number, dy: number) {
  return startX <= EDGE && dx > 70 && Math.abs(dy) < dx * 0.6;
}

/**
 * 日記: a sideways swipe across a day being read. Left goes to the next
 * (newer) day written, right to the earlier one; a swipe from the left edge
 * stays "back". Returns the day to open, or undefined.
 */
export function swipedDay(
  days: string[],
  current: string,
  startX: number,
  dx: number,
  dy: number
) {
  if (startX <= EDGE || Math.abs(dx) < 80 || Math.abs(dy) > Math.abs(dx) * 0.5)
    return undefined;
  const sorted = [...new Set(days)].sort();
  return dx < 0
    ? sorted.find((day) => day > current)
    : sorted.findLast((day) => day < current);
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
  // The iPhone app (ios/) has no browser back swipe either.
  const standalone =
    Boolean(nativeApp()) ||
    matchMedia('(display-mode: standalone)').matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  let start:
    | {
        x: number;
        y: number;
        // Last move, for release speed: a finger often rests, then flicks.
        last: { y: number; t: number; v: number };
        sheet?: HTMLElement;
      }
    | undefined;
  const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 0–1: how far the sheet is pulled; cms-ios.css fades the scrim by it.
  const root = document.documentElement.style;
  const fade = (amount?: number) =>
    amount === undefined
      ? root.removeProperty('--sheet-pull')
      : root.setProperty('--sheet-pull', String(Math.min(amount, 1)));

  const onStart = (event: TouchEvent) => {
    const touch = event.touches[0];
    const target = event.target as Element | null;
    if (event.touches.length !== 1 || !touch || !target) return;
    const sheet = target.closest<HTMLElement>(SHEETS) ?? undefined;
    // Only from the top of the sheet's scroll, not from a field, and not
    // while typing in one (the keyboard is up, as in Ben Journal's sheet).
    // A scrolled inner area (page settings' body) counts as the sheet's scroll.
    let scrolled = false;
    for (let el: Element | null = target; sheet && el; el = el.parentElement) {
      if (el.scrollTop > 0) scrolled = true;
      if (el === sheet) break;
    }
    if (
      sheet &&
      (scrolled ||
        target.closest('input, textarea, select, [contenteditable="true"]') ||
        sheet.querySelector(`:is(${TYPING}):focus`))
    ) {
      start = undefined;
      return;
    }
    start = {
      x: touch.clientX,
      y: touch.clientY,
      last: { y: touch.clientY, t: event.timeStamp, v: 0 },
      sheet,
    };
  };
  const onMove = (event: TouchEvent) => {
    const touch = event.touches[0];
    if (!start?.sheet || !touch) return;
    const pull = sheetPull(touch.clientX - start.x, touch.clientY - start.y);
    start.sheet.style.transition = 'none';
    start.sheet.style.transform = pull ? `translateY(${pull}px)` : '';
    fade(pull / (start.sheet.offsetHeight || 1));
    const { last } = start;
    const dt = event.timeStamp - last.t;
    if (dt > 0)
      start.last = {
        y: touch.clientY,
        t: event.timeStamp,
        v: (touch.clientY - last.y) / dt,
      };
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
      if (sheetCloses(pull, releaseSpeed(begun.last, event.timeStamp))) {
        if (still()) {
          closeSheet(sheet);
          sheet.style.transform = '';
          fade();
          return;
        }
        sheet.style.transform = 'translateY(100%)';
        fade(1);
        window.setTimeout(() => {
          closeSheet(sheet);
          sheet.style.transform = '';
          sheet.style.transition = '';
          fade();
        }, 180);
      } else {
        sheet.style.transform = '';
        fade();
      }
      return;
    }
    if (
      standalone &&
      isEdgeBack(begun.x, dx, dy) &&
      !document.querySelector('dialog[open]')
    )
      document
        .querySelector<HTMLButtonElement>(
          '.cms-sidebar-toggle[aria-expanded="false"]'
        )
        ?.click();
  };

  const onCancel = () => {
    if (start?.sheet) start.sheet.style.transform = '';
    fade();
    start = undefined;
  };

  // The keyboard shrinks a sheet (cms-ios.css); keep the field being typed in visible.
  const onResize = () =>
    requestAnimationFrame(() => {
      const field = document.activeElement;
      if (field?.matches(TYPING) && field.closest(SHEETS))
        field.scrollIntoView({ block: 'nearest' });
    });

  const options = { passive: true, capture: true } as const;
  window.visualViewport?.addEventListener('resize', onResize);
  document.addEventListener('touchstart', onStart, options);
  document.addEventListener('touchmove', onMove, options);
  document.addEventListener('touchend', onEnd, options);
  document.addEventListener('touchcancel', onCancel, options);
  return () => {
    window.visualViewport?.removeEventListener('resize', onResize);
    document.removeEventListener('touchstart', onStart, options);
    document.removeEventListener('touchmove', onMove, options);
    document.removeEventListener('touchend', onEnd, options);
    document.removeEventListener('touchcancel', onCancel, options);
  };
}
