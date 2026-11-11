import { describe, expect, it } from 'vitest';
import {
  compareOutputs,
  extractTestCasesFromMarkdown,
} from './leetcode-testcases';

describe('leetcode-testcases', () => {
  describe('compareOutputs', () => {
    it('matches exact strings', () => {
      expect(compareOutputs('42', '42')).toBe(true);
      expect(compareOutputs('hello', 'hello')).toBe(true);
      expect(compareOutputs('hello', 'world')).toBe(false);
    });

    it('matches JSON arrays and objects with different spacing', () => {
      expect(compareOutputs('[0, 1]', '[0,1]')).toBe(true);
      expect(compareOutputs('[1, 2, 3]', '[1,2,3]')).toBe(true);
      expect(compareOutputs('{"a": 1, "b": 2}', '{"b":2,"a":1}')).toBe(false); // key order unless sorted
      expect(compareOutputs('{"a": 1}', '{"a":1}')).toBe(true);
    });

    it('matches case-insensitive booleans', () => {
      expect(compareOutputs('true', 'True')).toBe(true);
      expect(compareOutputs('false', 'False')).toBe(true);
      expect(compareOutputs('true', 'false')).toBe(false);
    });

    it('matches whitespace-normalized strings', () => {
      expect(compareOutputs('a   b\n c', 'a b c')).toBe(true);
    });
  });

  describe('extractTestCasesFromMarkdown', () => {
    it('extracts examples from typical LeetCode markdown', () => {
      const sample = `
Given an array of integers nums and an integer target, return indices of the two numbers.

**Example 1:**

Input: nums = [2,7,11,15], target = 9
Output: [0,1]
Explanation: Because nums[0] + nums[1] == 9, we return [0, 1].

**Example 2:**

Input: nums = [3,2,4], target = 6
Output: [1,2]

**Example 3:**

Input: nums = [3,3], target = 6
Output: [0,1]

**Constraints:**
- 2 <= nums.length <= 10^4
`;

      const cases = extractTestCasesFromMarkdown(sample);
      expect(cases).toHaveLength(3);
      expect(cases[0]).toEqual({
        id: 'case-1',
        name: '範例 1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0,1]',
      });
      expect(cases[1]).toEqual({
        id: 'case-2',
        name: '範例 2',
        input: 'nums = [3,2,4], target = 6',
        expected: '[1,2]',
      });
      expect(cases[2]).toEqual({
        id: 'case-3',
        name: '範例 3',
        input: 'nums = [3,3], target = 6',
        expected: '[0,1]',
      });
    });

    it('handles markdown without examples gracefully', () => {
      expect(extractTestCasesFromMarkdown('')).toEqual([]);
      expect(
        extractTestCasesFromMarkdown('Just a problem description.')
      ).toEqual([]);
    });
  });
});
