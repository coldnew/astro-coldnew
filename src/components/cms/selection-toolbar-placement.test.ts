import { expect, it } from 'vitest';
import { placeSelectionToolbar } from './selection-toolbar-placement';

const view = { top: 0, bottom: 800, left: 0, right: 834 };
const size = { width: 360, height: 48 };

it('uses the lower side on touch with room for selection handles', () => {
  expect(
    placeSelectionToolbar({ top: 300, bottom: 324, left: 80 }, size, view, true)
  ).toMatchObject({ above: false, y: 356, maxHeight: 48 });
});

it('reserves native menu space above when the lower side is blocked', () => {
  expect(
    placeSelectionToolbar({ top: 720, bottom: 744, left: 80 }, size, view, true)
  ).toMatchObject({ above: true, y: 640, maxHeight: 48 });
});

it('hides instead of overlapping selection when keyboard leaves no safe room', () => {
  expect(
    placeSelectionToolbar(
      { top: 80, bottom: 200, left: 80 },
      size,
      { ...view, top: 20, bottom: 240 },
      true
    )
  ).toBeNull();
  expect(
    placeSelectionToolbar({ top: 850, bottom: 874, left: 80 }, size, view, true)
  ).toBeNull();
});

it('keeps desktop above-selection placement and follows a panned viewport', () => {
  expect(
    placeSelectionToolbar(
      { top: 300, bottom: 324, left: 80 },
      size,
      view,
      false
    )
  ).toMatchObject({ above: true, y: 292 });
  expect(
    placeSelectionToolbar(
      { top: 180, bottom: 204, left: 10 },
      size,
      { top: 100, bottom: 400, left: 30, right: 500 },
      true
    )
  ).toMatchObject({ x: 38, above: false, y: 236 });
});
