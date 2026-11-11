import { describe, expect, it } from 'vitest';
import {
  calculateLeetCodeStats,
  computeNextReview,
  REVIEW_INTERVALS,
} from './leetcode-spaced-repetition';

describe('leetcode-spaced-repetition', () => {
  describe('computeNextReview', () => {
    it('schedules next review according to intervals for practicing problems', () => {
      const now = new Date('2026-11-11T00:00:00Z');
      const stage0 = computeNextReview({
        reviewCount: 0,
        status: '練習中',
        now,
      });
      expect(stage0.intervalDays).toBe(1);
      expect(stage0.nextReviewDate).toBe('2026-11-12');
      expect(stage0.reviewCount).toBe(1);

      const stage1 = computeNextReview({
        reviewCount: 1,
        status: '練習中',
        now,
      });
      expect(stage1.intervalDays).toBe(2);
      expect(stage1.nextReviewDate).toBe('2026-11-13');

      const stage2 = computeNextReview({
        reviewCount: 2,
        status: '練習中',
        now,
      });
      expect(stage2.intervalDays).toBe(4);
      expect(stage2.nextReviewDate).toBe('2026-11-15');
    });

    it('resets interval to 1 day when status is 需重刷', () => {
      const now = new Date('2026-11-11T00:00:00Z');
      const result = computeNextReview({
        reviewCount: 5,
        status: '需重刷',
        now,
      });
      expect(result.intervalDays).toBe(1);
      expect(result.nextReviewDate).toBe('2026-11-12');
      expect(result.reviewCount).toBe(0);
    });

    it('sets longer interval (60 days) when mastered', () => {
      const now = new Date('2026-11-11T00:00:00Z');
      const result = computeNextReview({
        reviewCount: 3,
        status: '已掌握',
        now,
      });
      expect(result.intervalDays).toBe(
        REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1]
      );
      expect(result.nextReviewDate).toBe('2027-01-10');
    });
  });

  describe('calculateLeetCodeStats', () => {
    const today = '2026-11-11';
    const sampleRows = [
      {
        values: {
          難度: 'Easy',
          狀態: '已掌握',
          下次複習: '2026-11-20',
        },
      },
      {
        values: {
          難度: 'Medium',
          狀態: '練習中',
          下次複習: '2026-11-11', // due today
        },
      },
      {
        values: {
          難度: 'Hard',
          狀態: '需重刷',
          下次複習: '2026-11-05', // overdue
        },
      },
      {
        values: {
          難度: 'Easy',
          狀態: '未開始',
          下次複習: null,
        },
      },
    ];

    it('calculates total, difficulty breakdown, and status distribution', () => {
      const stats = calculateLeetCodeStats(sampleRows, today);
      expect(stats.total).toBe(4);
      expect(stats.byDifficulty).toEqual({
        Easy: 2,
        Medium: 1,
        Hard: 1,
      });
      expect(stats.byStatus).toEqual({
        未開始: 1,
        練習中: 1,
        已掌握: 1,
        需重刷: 1,
      });
      // 1 due today (2026-11-11) + 1 overdue (2026-11-05) = 2
      expect(stats.dueCount).toBe(2);
      // 1 mastered out of 4 total = 25%
      expect(stats.masteredPercentage).toBe(25);
    });

    it('handles empty rows gracefully', () => {
      const stats = calculateLeetCodeStats([], today);
      expect(stats.total).toBe(0);
      expect(stats.dueCount).toBe(0);
      expect(stats.masteredPercentage).toBe(0);
    });
  });
});
