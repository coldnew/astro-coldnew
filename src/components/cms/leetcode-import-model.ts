export type LeetCodeDifficulty = 'Easy' | 'Medium' | 'Hard';

export const DIFFICULTY_COLORS: Record<
  LeetCodeDifficulty,
  { bg: string; text: string }
> = {
  Easy: {
    bg: 'var(--cms-c-e6f4ea, #e6f4ea)',
    text: 'var(--cms-c-137333, #137333)',
  },
  Medium: {
    bg: 'var(--cms-c-fef7e0, #fef7e0)',
    text: 'var(--cms-c-b06000, #b06000)',
  },
  Hard: {
    bg: 'var(--cms-c-fce8e6, #fce8e6)',
    text: 'var(--cms-c-c5221f, #c5221f)',
  },
};

export const PRACTICE_STATUSES = [
  '未開始',
  '練習中',
  '已掌握',
  '需重刷',
] as const;
export type PracticeStatus = (typeof PRACTICE_STATUSES)[number];

export const SUPPORTED_LANGUAGES = [
  { label: 'C++', value: 'C++' },
  { label: 'Python 3', value: 'Python3' },
  { label: 'Rust', value: 'Rust' },
  { label: 'Go', value: 'Go' },
  { label: 'Java', value: 'Java' },
  { label: 'TypeScript', value: 'TypeScript' },
];

export function validateLeetCodeInput(input: string): {
  valid: boolean;
  error?: string;
} {
  const trimmed = input.trim();
  if (!trimmed) {
    return { valid: false, error: '請輸入 LeetCode 題目網址或代稱' };
  }
  // Check valid patterns (URL or slug)
  const isUrl =
    /(?:https?:\/\/)?(?:[a-zA-Z0-9-]+\.)?leetcode\.(?:com|cn)\/problems\/[a-zA-Z0-9-]+/i.test(
      trimmed
    );
  const isPath = /^\/?problems\/[a-zA-Z0-9-]+/i.test(trimmed);
  const isSlug = /^[a-zA-Z0-9-]+$/.test(trimmed);

  if (!isUrl && !isPath && !isSlug) {
    return {
      valid: false,
      error: '無效的 LeetCode 題目網址或代稱，請輸入如 two-sum 或題目完整網址',
    };
  }
  return { valid: true };
}
