import { expect, it } from 'vitest';
import { isEdgeBack, sheetCloses, sheetPull } from './ios-gestures';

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

it('closes a sheet on a long pull or a short flick, not a slow nudge', () => {
  expect(sheetCloses(120, 900)).toBe(true); // slow but far
  expect(sheetCloses(50, 60)).toBe(true); // flick
  expect(sheetCloses(50, 600)).toBe(false); // slow and short
  expect(sheetCloses(15, 10)).toBe(false); // a tap jitter
});
