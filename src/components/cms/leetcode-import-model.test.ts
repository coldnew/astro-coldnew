import { describe, expect, it } from 'vitest';
import {
  DIFFICULTY_COLORS,
  PRACTICE_STATUSES,
  SUPPORTED_LANGUAGES,
  validateLeetCodeInput,
} from './leetcode-import-model';

describe('leetcode-import-model', () => {
  it('has difficulty colors and supported statuses', () => {
    expect(DIFFICULTY_COLORS.Easy).toBeDefined();
    expect(DIFFICULTY_COLORS.Medium).toBeDefined();
    expect(DIFFICULTY_COLORS.Hard).toBeDefined();
    expect(PRACTICE_STATUSES).toContain('練習中');
    expect(SUPPORTED_LANGUAGES.some((l) => l.value === 'C++')).toBe(true);
    expect(SUPPORTED_LANGUAGES.some((l) => l.value === 'Python3')).toBe(true);
  });

  it('validates leetcode input strings correctly', () => {
    expect(
      validateLeetCodeInput('https://leetcode.com/problems/two-sum/')
    ).toEqual({ valid: true });
    expect(
      validateLeetCodeInput('https://leetcode.cn/problems/two-sum/description/')
    ).toEqual({ valid: true });
    expect(validateLeetCodeInput('two-sum')).toEqual({ valid: true });
    expect(validateLeetCodeInput('3sum')).toEqual({ valid: true });

    expect(validateLeetCodeInput('')).toEqual({
      valid: false,
      error: '請輸入 LeetCode 題目網址或代稱',
    });
    expect(validateLeetCodeInput('https://github.com/something')).toEqual({
      valid: false,
      error: expect.stringContaining('無效的 LeetCode 題目網址或代稱'),
    });
  });
});
