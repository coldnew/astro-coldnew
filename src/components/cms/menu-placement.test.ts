import { expect, test } from 'vitest';
import { placeMenu } from './menu-placement';

const view = { top: 0, bottom: 1000, left: 0, right: 800 };
const size = { width: 320, height: 420 };

test('below the caret when it fits', () => {
  expect(placeMenu({ top: 100, bottom: 120, left: 50 }, size, view)).toEqual({
    x: 50,
    y: 128,
    above: false,
    maxHeight: 420,
  });
});

test('above the caret near the bottom of the screen, never past it', () => {
  const p = placeMenu({ top: 900, bottom: 920, left: 50 }, size, view);
  expect(p).toMatchObject({ above: true, y: 892, maxHeight: 420 });
});

test('the on-screen keyboard counts as the bottom of the screen', () => {
  // Keyboard covers the lower half: only 500px are visible.
  const keyboard = { ...view, bottom: 500 };
  const p = placeMenu({ top: 400, bottom: 420, left: 50 }, size, keyboard);
  expect(p.above).toBe(true);
  expect(p.y - p.maxHeight).toBeGreaterThanOrEqual(keyboard.top + 8);
});

test('shrinks and scrolls when neither side has full room', () => {
  const short = { ...view, bottom: 400 };
  const p = placeMenu({ top: 150, bottom: 170, left: 50 }, size, short);
  expect(p.maxHeight).toBeLessThan(420);
  if (p.above) expect(p.y - p.maxHeight).toBeGreaterThanOrEqual(8);
  else expect(p.y + p.maxHeight).toBeLessThanOrEqual(392);
});

test('stays inside the sides', () => {
  expect(placeMenu({ top: 100, bottom: 120, left: 700 }, size, view).x).toBe(
    472
  );
  expect(placeMenu({ top: 100, bottom: 120, left: -20 }, size, view).x).toBe(8);
});

test('offscreen anchors stay inside a panned keyboard viewport', () => {
  const keyboard = { top: 60, bottom: 320, left: 20, right: 420 };
  for (const anchor of [
    { top: 800, bottom: 820, left: 900 },
    { top: -200, bottom: -180, left: -20 },
  ]) {
    const p = placeMenu(anchor, size, keyboard);
    const top = p.above ? p.y - p.maxHeight : p.y;
    expect(top).toBeGreaterThanOrEqual(68);
    expect(top + p.maxHeight).toBeLessThanOrEqual(312);
    expect(p.x).toBeGreaterThanOrEqual(28);
    expect(p.x + size.width).toBeLessThanOrEqual(412);
  }
});

test('uses the larger side when a tall menu cannot fit below', () => {
  expect(placeMenu({ top: 600, bottom: 620, left: 50 }, size, view).above).toBe(
    true
  );
});

test('a formatting toolbar prefers above the text without losing keyboard bounds', () => {
  const anchor = { top: 300, bottom: 320, left: 50 };
  expect(
    placeMenu(anchor, { width: 300, height: 44 }, view, 8, 8, true).above
  ).toBe(true);
  const p = placeMenu(
    { top: 10, bottom: 30, left: 50 },
    { width: 300, height: 44 },
    { ...view, bottom: 200 },
    8,
    8,
    true
  );
  expect(p.above).toBe(false);
  expect(p.y + p.maxHeight).toBeLessThanOrEqual(192);
});
