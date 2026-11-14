import { expect, test } from 'vitest';
import { edgeScrollSpeed } from './touch-block-drag';

test('scrolls only near the visible edges, in either direction', () => {
  expect(edgeScrollSpeed(400, 100, 800)).toBe(0);
  expect(edgeScrollSpeed(100, 100, 800)).toBe(-18);
  expect(edgeScrollSpeed(800, 100, 800)).toBe(18);
  expect(edgeScrollSpeed(132, 100, 800)).toBe(-9);
  expect(edgeScrollSpeed(768, 100, 800)).toBe(9);
});

test('scales edge zones for keyboard viewports and caps speed outside them', () => {
  expect(edgeScrollSpeed(160, 60, 260)).toBe(0);
  expect(edgeScrollSpeed(85, 60, 260)).toBe(-9);
  expect(edgeScrollSpeed(-100, 60, 260)).toBe(-18);
  expect(edgeScrollSpeed(1000, 60, 260)).toBe(18);
});
