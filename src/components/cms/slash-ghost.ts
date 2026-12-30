import { useLayoutEffect, useState } from 'react';

/** Where the gray slash completion goes: right after the caret, in its font. */
export type GhostPlace = {
  left: number;
  top: number;
  height: number;
  font: {
    fontFamily: string;
    fontSize: string;
    fontWeight: string;
    fontStyle: string;
    letterSpacing: string;
  };
  color: string;
};

/**
 * Places the slash menu's gray completion (`slashGhost`) after the typed
 * query `search`, following scrolling and resizing. Null when there is none
 * or the caret is not right after the query.
 */
export function useSlashGhostPlace(slashGhost: string, search: string) {
  const [ghostPlace, setGhostPlace] = useState<GhostPlace | null>(null);
  useLayoutEffect(() => {
    if (!slashGhost) {
      setGhostPlace(null);
      return;
    }
    const place = () => {
      const selection = window.getSelection();
      const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
      const node = range?.startContainer;
      const element = node?.nodeType === 1 ? node : node?.parentElement;
      // Only right after the typed query, never while an IME composes.
      if (
        !range?.collapsed ||
        !(element instanceof Element) ||
        !element.closest('.yoopta-editor') ||
        !(range.startContainer.textContent ?? '')
          .slice(0, range.startOffset)
          .endsWith(search)
      ) {
        setGhostPlace(null);
        return;
      }
      const rect = range.getClientRects()[0] ?? range.getBoundingClientRect();
      if (!rect || (!rect.height && !rect.top)) {
        setGhostPlace(null);
        return;
      }
      const style = getComputedStyle(element);
      setGhostPlace({
        left: rect.right,
        top: rect.top,
        height: rect.height,
        // Safari leaves the font shorthand empty; copy its parts.
        font: {
          fontFamily: style.fontFamily,
          fontSize: style.fontSize,
          fontWeight: style.fontWeight,
          fontStyle: style.fontStyle,
          letterSpacing: style.letterSpacing,
        },
        color: style.color,
      });
    };
    place();
    window.addEventListener('scroll', place, true);
    window.addEventListener('resize', place);
    return () => {
      window.removeEventListener('scroll', place, true);
      window.removeEventListener('resize', place);
    };
  }, [slashGhost, search]);
  return ghostPlace;
}
