import { describe, expect, it, vi } from 'vitest';
import {
  createLeetCodeService,
  extractLeetCodeSlug,
  htmlToMarkdown,
} from './leetcode-service.mjs';

describe('extractLeetCodeSlug', () => {
  it('extracts slug from various URL formats', () => {
    expect(extractLeetCodeSlug('https://leetcode.com/problems/two-sum/')).toBe(
      'two-sum'
    );
    expect(
      extractLeetCodeSlug('https://leetcode.com/problems/two-sum/description/')
    ).toBe('two-sum');
    expect(extractLeetCodeSlug('http://leetcode.com/problems/two-sum')).toBe(
      'two-sum'
    );
    expect(extractLeetCodeSlug('https://leetcode.cn/problems/two-sum/')).toBe(
      'two-sum'
    );
    expect(extractLeetCodeSlug('leetcode.com/problems/3sum')).toBe('3sum');
    expect(
      extractLeetCodeSlug(
        '/problems/longest-substring-without-repeating-characters/'
      )
    ).toBe('longest-substring-without-repeating-characters');
  });

  it('accepts raw slug strings', () => {
    expect(extractLeetCodeSlug('two-sum')).toBe('two-sum');
    expect(extractLeetCodeSlug('3sum')).toBe('3sum');
    expect(extractLeetCodeSlug('  climbing-stairs  ')).toBe('climbing-stairs');
  });

  it('rejects invalid inputs', () => {
    expect(() => extractLeetCodeSlug('')).toThrow(
      '請輸入 LeetCode 題目網址或代稱'
    );
    expect(() => extractLeetCodeSlug('   ')).toThrow(
      '請輸入 LeetCode 題目網址或代稱'
    );
    expect(() => extractLeetCodeSlug('https://example.com/something')).toThrow(
      '無效的 LeetCode 題目網址或代稱'
    );
    expect(() => extractLeetCodeSlug('not a valid slug!@#$')).toThrow(
      '無效的 LeetCode 題目網址或代稱'
    );
  });
});

describe('htmlToMarkdown', () => {
  it('converts basic LeetCode HTML to clean markdown', async () => {
    const html = `
      <p>Given an array of integers <code>nums</code> and an integer <code>target</code>.</p>
      <p><strong>Example 1:</strong></p>
      <pre><strong>Input:</strong> nums = [2,7,11,15], target = 9
<strong>Output:</strong> [0,1]</pre>
    `;
    const md = await htmlToMarkdown(html);
    expect(md).toContain(
      'Given an array of integers `nums` and an integer `target`.'
    );
    expect(md).toContain('**Example 1:**');
    expect(md).toContain('Input: nums = [2,7,11,15], target = 9');
  });

  it('returns empty string for null or empty input', async () => {
    expect(await htmlToMarkdown('')).toBe('');
    expect(await htmlToMarkdown(null)).toBe('');
  });
});

describe('createLeetCodeService', () => {
  it('fetches and formats question data successfully', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          question: {
            questionId: '1',
            questionFrontendId: '1',
            title: 'Two Sum',
            titleSlug: 'two-sum',
            difficulty: 'Easy',
            topicTags: [
              { name: 'Array', slug: 'array' },
              { name: 'Hash Table', slug: 'hash-table' },
            ],
            content: '<p>Given an array...</p>',
            codeSnippets: [
              { lang: 'C++', langSlug: 'cpp', code: 'class Solution {};' },
              {
                lang: 'Python3',
                langSlug: 'python3',
                code: 'class Solution: pass',
              },
            ],
          },
        },
      }),
    });

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    const question = await service.fetchQuestion(
      'https://leetcode.com/problems/two-sum/'
    );

    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(question).toEqual({
      lcId: '1',
      title: 'Two Sum',
      titleSlug: 'two-sum',
      difficulty: 'Easy',
      tags: ['Array', 'Hash Table'],
      markdown: expect.stringContaining('Given an array...'),
      codeSnippets: [
        { lang: 'C++', langSlug: 'cpp', code: 'class Solution {};' },
        { lang: 'Python3', langSlug: 'python3', code: 'class Solution: pass' },
      ],
      url: 'https://leetcode.com/problems/two-sum/',
    });
  });

  it('handles non-existent question with 404 error', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          question: null,
        },
      }),
    });

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    await expect(
      service.fetchQuestion('non-existent-question')
    ).rejects.toMatchObject({
      status: 404,
      message: '找不到此 LeetCode 題目，請確認題號或網址名稱是否正確。',
    });
  });

  it('handles 429 rate limit error', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      body: { cancel: vi.fn() },
    });

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    await expect(service.fetchQuestion('two-sum')).rejects.toMatchObject({
      status: 429,
      message: 'LeetCode 存取受到頻率限制，請稍候重試。',
    });
  });

  it('handles network failure', async () => {
    const mockFetch = vi.fn().mockRejectedValue(new Error('Fetch failed'));

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    await expect(service.fetchQuestion('two-sum')).rejects.toMatchObject({
      status: 502,
      message: '無法連線到 LeetCode，請檢查網路連線或稍後重試。',
    });
  });

  it('fetches and formats daily problem successfully', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          activeDailyCodingChallengeQuestion: {
            date: '2026-11-11',
            link: '/problems/longest-substring-without-repeating-characters/',
            question: {
              questionId: '3',
              questionFrontendId: '3',
              title: 'Longest Substring Without Repeating Characters',
              titleSlug: 'longest-substring-without-repeating-characters',
              difficulty: 'Medium',
              topicTags: [{ name: 'Hash Table', slug: 'hash-table' }],
              content: '<p>Given a string s...</p>',
              codeSnippets: [
                {
                  lang: 'Python3',
                  langSlug: 'python3',
                  code: 'class Solution: pass',
                },
              ],
            },
          },
        },
      }),
    });

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    const daily = await service.fetchDailyProblem();

    expect(daily.date).toBe('2026-11-11');
    expect(daily.link).toBe(
      'https://leetcode.com/problems/longest-substring-without-repeating-characters/'
    );
    expect(daily.question.lcId).toBe('3');
    expect(daily.question.title).toBe(
      'Longest Substring Without Repeating Characters'
    );
    expect(daily.question.difficulty).toBe('Medium');
    expect(daily.question.tags).toEqual(['Hash Table']);
    expect(daily.question.codeSnippets).toHaveLength(1);
  });

  it('handles missing daily problem with 404', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        data: {
          activeDailyCodingChallengeQuestion: null,
        },
      }),
    });

    const service = createLeetCodeService({ fetchImpl: mockFetch });
    await expect(service.fetchDailyProblem()).rejects.toMatchObject({
      status: 404,
      message: '找不到今日 LeetCode 每日一題資料。',
    });
  });
});
