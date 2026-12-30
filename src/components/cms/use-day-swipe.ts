import { useEffect, useRef } from 'react';
import { swipedDay } from './ios-gestures';

/**
 * 日記 on a touch screen: swiping sideways across the day being read opens
 * the next or earlier day. Photos, code, tables and dialogs keep their own
 * sideways scrolling.
 */
export function useDaySwipe(
  readingDay: string | undefined,
  days: string[],
  open: (day: string) => unknown
) {
  const latest = useRef({ days, open });
  latest.current = { days, open };
  useEffect(() => {
    if (!readingDay || !matchMedia('(pointer: coarse)').matches) return;
    let start: { x: number; y: number } | undefined;
    const down = (event: TouchEvent) => {
      const touch = event.touches[0];
      const target = event.target as Element | null;
      start =
        event.touches.length === 1 &&
        touch &&
        target?.closest('.cms-main') &&
        !target.closest('.note-carousel, pre, table, [role="dialog"]')
          ? { x: touch.clientX, y: touch.clientY }
          : undefined;
    };
    const up = (event: TouchEvent) => {
      const touch = event.changedTouches[0];
      if (!start || !touch) return;
      const day = swipedDay(
        latest.current.days,
        readingDay,
        start.x,
        touch.clientX - start.x,
        touch.clientY - start.y
      );
      start = undefined;
      if (day) void latest.current.open(day);
    };
    document.addEventListener('touchstart', down, { passive: true });
    document.addEventListener('touchend', up);
    return () => {
      document.removeEventListener('touchstart', down);
      document.removeEventListener('touchend', up);
    };
  }, [readingDay]);
}
