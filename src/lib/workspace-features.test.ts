import { expect, test } from 'vitest';
import {
  featureLabel,
  isPrivateWorkspace,
  privateFeature,
  workspaceFeatures,
} from './workspace-features';

test('only known features, once each, in a stable order', () => {
  expect(workspaceFeatures(['finance', 'leetcode', 'finance', 'nope'])).toEqual(
    ['leetcode', 'finance']
  );
  expect(workspaceFeatures(undefined)).toEqual([]);
  expect(workspaceFeatures('leetcode')).toEqual([]);
  expect(featureLabel('leetcode')).toBe('刷題');
});

test('理財 and 日記 always make a workspace private', () => {
  expect(isPrivateWorkspace({ features: ['diary'] })).toBe(true);
  expect(isPrivateWorkspace({ features: ['finance'] })).toBe(true);
  expect(isPrivateWorkspace({ features: ['leetcode'] })).toBe(false);
  expect(privateFeature(['leetcode', 'diary'])?.label).toBe('日記');
});
