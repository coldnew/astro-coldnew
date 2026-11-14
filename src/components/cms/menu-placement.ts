/** The part of the page the reader can see, in layout-viewport pixels. */
export type VisibleArea = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

/**
 * What is actually visible: on an iPad or phone the on-screen keyboard
 * covers the bottom of the page, which only `visualViewport` reports.
 */
export function visibleArea(): VisibleArea {
  const view = window.visualViewport;
  if (view)
    return {
      top: view.offsetTop,
      bottom: view.offsetTop + view.height,
      left: view.offsetLeft,
      right: view.offsetLeft + view.width,
    };
  return {
    top: 0,
    bottom: window.innerHeight,
    left: 0,
    right: window.innerWidth,
  };
}

export type MenuPlacement = {
  x: number;
  /** Top edge when below the caret; bottom edge when above it. */
  y: number;
  above: boolean;
  maxHeight: number;
};

/**
 * Places a caret menu below the caret, or above it when there is clearly
 * more room there (the keyboard or the bottom of the screen is close),
 * never outside the visible area. The menu scrolls when it is taller than
 * the room it gets.
 */
export function placeMenu(
  anchor: { top: number; bottom: number; left: number },
  size: { width: number; height: number },
  view: VisibleArea = visibleArea(),
  gap = 8,
  margin = 8,
  preferAbove = false
): MenuPlacement {
  const top = Math.max(
    view.top + margin,
    Math.min(anchor.top - gap, view.bottom - margin)
  );
  const bottom = Math.max(
    view.top + margin,
    Math.min(anchor.bottom + gap, view.bottom - margin)
  );
  const below = view.bottom - margin - bottom;
  const above = top - (view.top + margin);
  const x = Math.max(
    view.left + margin,
    Math.min(anchor.left, view.right - size.width - margin)
  );
  const fitsBelow = below >= size.height;
  const useAbove =
    (preferAbove && above >= size.height) || (!fitsBelow && above > below);
  if (!useAbove)
    return {
      x,
      y: bottom,
      above: false,
      maxHeight: Math.max(0, Math.min(size.height, below)),
    };
  return {
    x,
    y: top,
    above: true,
    maxHeight: Math.max(0, Math.min(size.height, above)),
  };
}

/** Inline style for a fixed menu from `placeMenu`. */
export function menuStyle(placement: MenuPlacement) {
  return placement.above
    ? {
        left: placement.x,
        bottom: document.documentElement.clientHeight - placement.y,
        maxHeight: placement.maxHeight,
      }
    : { left: placement.x, top: placement.y, maxHeight: placement.maxHeight };
}
