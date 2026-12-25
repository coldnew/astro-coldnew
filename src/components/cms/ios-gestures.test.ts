import { expect, it } from 'vitest';
import {
  isEdgeBack,
  releaseSpeed,
  sheetCloses,
  sheetPull,
  swipedDay,
} from './ios-gestures';

it('reads a downward pull on a sheet, not a sideways or upward one', () => {
  expect(sheetPull(5, 120)).toBe(120);
  expect(sheetPull(0, -40)).toBe(0);
  expect(sheetPull(150, 100)).toBe(0);
});

it('takes only a mostly horizontal swipe from the left edge as back', () => {
  expect(isEdgeBack(8, 120, 20)).toBe(true);
  expect(isEdgeBack(60, 120, 20)).toBe(false); // not from the edge
  expect(isEdgeBack(8, 40, 0)).toBe(false); // too short
  expect(isEdgeBack(8, 100, 90)).toBe(false); // a scroll, not a swipe
});

it('closes a sheet on a long pull or a short fast flick, not a slow nudge', () => {
  expect(sheetCloses(120, 0)).toBe(true); // slow but far
  expect(sheetCloses(50, 0.8)).toBe(true); // flick
  expect(sheetCloses(50, 0.1)).toBe(false); // slow and short
  expect(sheetCloses(15, 2)).toBe(false); // a tap jitter
});

it('uses the speed of the last move, so resting first still allows a flick', () => {
  expect(releaseSpeed({ y: 0, t: 1000, v: 0.9 }, 1016)).toBe(0.9);
  expect(releaseSpeed({ y: 0, t: 1000, v: 0.9 }, 1300)).toBe(0); // stopped, then let go
});

it('swiping across a diary day goes to the newer or earlier day', () => {
  const days = ['2026-12-20', '2026-12-24', '2026-12-22', '2026-12-24'];
  expect(swipedDay(days, '2026-12-22', 200, -120, 10)).toBe('2026-12-24');
  expect(swipedDay(days, '2026-12-22', 200, 120, 10)).toBe('2026-12-20');
  expect(swipedDay(days, '2026-12-24', 200, -120, 10)).toBeUndefined();
  // From the edge it is "back"; mostly vertical is a scroll; short is a tap.
  expect(swipedDay(days, '2026-12-22', 10, 120, 10)).toBeUndefined();
  expect(swipedDay(days, '2026-12-22', 200, -120, 90)).toBeUndefined();
  expect(swipedDay(days, '2026-12-22', 200, -40, 0)).toBeUndefined();
});
