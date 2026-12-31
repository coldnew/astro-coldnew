import { expect, test } from 'vitest';
import { largeTitleRootMargin } from './LargeTitle';

test('large title rootMargin stays a WebKit length when the bar edge is unusable', () => {
  expect(largeTitleRootMargin(96.4)).toBe('-96px 0px 0px 0px');
  expect(largeTitleRootMargin(0)).toBe('-0px 0px 0px 0px');
  expect(largeTitleRootMargin(-48)).toBe('-0px 0px 0px 0px');
  expect(largeTitleRootMargin(Number.NaN)).toBe('-0px 0px 0px 0px');
  expect(largeTitleRootMargin(undefined)).toBe('-0px 0px 0px 0px');
});
