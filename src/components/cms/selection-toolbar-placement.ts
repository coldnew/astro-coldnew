import {
  type MenuPlacement,
  placeMenu,
  type VisibleArea,
} from './menu-placement';

/** Safari does not expose its native menu bounds. Reserve room above the
 * selection and below its handles; prefer the opposite (lower) side on touch. */
export function placeSelectionToolbar(
  anchor: { top: number; bottom: number; left: number },
  size: { width: number; height: number },
  view: VisibleArea,
  touch: boolean
): MenuPlacement | null {
  if (anchor.bottom < view.top || anchor.top > view.bottom) return null;
  const placement = placeMenu(
    touch
      ? { ...anchor, top: anchor.top - 72, bottom: anchor.bottom + 24 }
      : anchor,
    size,
    view,
    8,
    8,
    !touch
  );
  // Do not clamp a toolbar over the selection or show a sliver of controls.
  if (
    touch &&
    (placement.maxHeight < Math.min(40, size.height) ||
      (placement.above
        ? placement.y > anchor.top - 80
        : placement.y < anchor.bottom + 32))
  )
    return null;
  return placement;
}
