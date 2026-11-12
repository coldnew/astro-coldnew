import { expect, test } from 'vitest';
import { featureLabel, workspaceFeatures } from './workspace-features';

test('only known features, once each, in a stable order', () => {
  expect(workspaceFeatures(['finance', 'leetcode', 'finance', 'nope'])).toEqual(
    ['leetcode', 'finance']
  );
  expect(workspaceFeatures(undefined)).toEqual([]);
  expect(workspaceFeatures('leetcode')).toEqual([]);
  expect(featureLabel('leetcode')).toBe('刷題');
});
