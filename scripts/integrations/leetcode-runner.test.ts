import { describe, expect, it } from 'vitest';
import {
  parseLeetCodeInputToArgs,
  runCodeAgainstCases,
} from './leetcode-runner.mjs';

describe('parseLeetCodeInputToArgs', () => {
  it('parses multiple variable assignments with numbers and arrays', () => {
    const input = 'nums = [2,7,11,15], target = 9';
    const args = parseLeetCodeInputToArgs(input);
    expect(args).toEqual([[2, 7, 11, 15], 9]);
  });

  it('parses string assignments', () => {
    const input = 's = "abcabcbb"';
    const args = parseLeetCodeInputToArgs(input);
    expect(args).toEqual(['abcabcbb']);
  });

  it('parses boolean and number assignments', () => {
    const input = 'flag = true, count = 42, empty = null';
    const args = parseLeetCodeInputToArgs(input);
    expect(args).toEqual([true, 42, null]);
  });

  it('parses raw JSON input when no assignments present', () => {
    const input = '[1, 2, 3]';
    const args = parseLeetCodeInputToArgs(input);
    expect(args).toEqual([[1, 2, 3]]);
  });

  it('handles empty input gracefully', () => {
    expect(parseLeetCodeInputToArgs('')).toEqual([]);
    expect(parseLeetCodeInputToArgs(null)).toEqual([]);
  });
});

describe('runCodeAgainstCases (JavaScript / TypeScript)', () => {
  it('runs valid JavaScript solution and marks all cases passed', async () => {
    const code = `
function twoSum(nums, target) {
  const map = new Map();
  for (let i = 0; i < nums.length; i++) {
    const complement = target - nums[i];
    if (map.has(complement)) {
      return [map.get(complement), i];
    }
    map.set(nums[i], i);
  }
  return [];
}
    `;
    const cases = [
      {
        id: '1',
        name: '範例 1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0,1]',
      },
      {
        id: '2',
        name: '範例 2',
        input: 'nums = [3,2,4], target = 6',
        expected: '[1,2]',
      },
    ];

    const result = await runCodeAgainstCases({
      lang: 'javascript',
      code,
      cases,
    });

    expect(result.results).toHaveLength(2);
    expect(result.results[0].passed).toBe(true);
    expect(result.results[0].actual).toBe('[0,1]');
    expect(result.results[1].passed).toBe(true);
    expect(result.results[1].actual).toBe('[1,2]');
  });

  it('detects and flags failed test cases', async () => {
    const code = `
function twoSum(nums, target) {
  return [0, 0]; // wrong answer
}
    `;
    const cases = [
      {
        id: '1',
        name: '範例 1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0,1]',
      },
    ];

    const result = await runCodeAgainstCases({
      lang: 'javascript',
      code,
      cases,
    });

    expect(result.results[0].passed).toBe(false);
    expect(result.results[0].actual).toBe('[0,0]');
  });

  it('supports Solution class methods', async () => {
    const code = `
class Solution {
  isPalindrome(s: string): boolean {
    const clean = s.toLowerCase().replace(/[^a-z0-9]/g, '');
    return clean === clean.split('').reverse().join('');
  }
}
    `;
    const cases = [
      {
        id: '1',
        input: 's = "A man, a plan, a canal: Panama"',
        expected: 'true',
      },
      {
        id: '2',
        input: 's = "race a car"',
        expected: 'false',
      },
    ];

    const result = await runCodeAgainstCases({
      lang: 'typescript',
      code,
      cases,
    });

    expect(result.results[0].passed).toBe(true);
    expect(result.results[1].passed).toBe(true);
  });

  it('aborts on infinite loop and enforces timeout', async () => {
    const code = `
function loopForever() {
  while (true) {}
}
    `;
    const cases = [{ id: '1', input: 'x = 1', expected: '1' }];

    await expect(
      runCodeAgainstCases({
        lang: 'javascript',
        code,
        cases,
        timeoutMs: 500,
      })
    ).rejects.toMatchObject({
      status: 408,
      message: expect.stringContaining('逾時'),
    });
  }, 10000);
});

describe('runCodeAgainstCases (Python 3)', () => {
  it('runs valid Python solution', async () => {
    const code = `
class Solution:
    def twoSum(self, nums, target):
        lookup = {}
        for i, num in enumerate(nums):
            diff = target - num
            if diff in lookup:
                return [lookup[diff], i]
            lookup[num] = i
        return []
    `;
    const cases = [
      {
        id: '1',
        input: 'nums = [2,7,11,15], target = 9',
        expected: '[0, 1]',
      },
    ];

    const result = await runCodeAgainstCases({
      lang: 'python3',
      code,
      cases,
    });

    expect(result.results[0].passed).toBe(true);
    expect(result.results[0].actual).toBe('[0, 1]');
  });
});
