export const REVIEW_INTERVALS = [1, 2, 4, 7, 15, 30, 60] as const;

export type NextReviewResult = {
  nextReviewDate: string;
  reviewCount: number;
  intervalDays: number;
  isOverdue: boolean;
};

export type LeetCodeStats = {
  total: number;
  byDifficulty: {
    Easy: number;
    Medium: number;
    Hard: number;
  };
  byStatus: {
    未開始: number;
    練習中: number;
    已掌握: number;
    需重刷: number;
  };
  dueCount: number;
  masteredPercentage: number;
};

const formatDate = (date: Date): string => date.toISOString().slice(0, 10);

/**
 * Computes the next Ebbinghaus spaced-repetition review date based on status and review stage.
 */
export function computeNextReview(options: {
  lastReviewDate?: string | null;
  reviewCount?: number;
  status?: string | null;
  now?: Date;
}): NextReviewResult {
  const baseDate = options.now ? new Date(options.now) : new Date();
  const currentCount = Math.max(0, options.reviewCount ?? 0);
  const status = options.status ?? '練習中';

  // If status is 需重刷, reset interval to day 1
  let nextCount = currentCount + 1;
  let intervalDays: number = REVIEW_INTERVALS[0];

  if (status === '需重刷') {
    nextCount = 0;
    intervalDays = 1;
  } else if (status === '已掌握') {
    intervalDays = REVIEW_INTERVALS[REVIEW_INTERVALS.length - 1]; // 60 days
  } else {
    const idx = Math.min(currentCount, REVIEW_INTERVALS.length - 1);
    intervalDays = REVIEW_INTERVALS[idx];
  }

  const nextDate = new Date(baseDate);
  nextDate.setDate(nextDate.getDate() + intervalDays);
  const nextReviewDate = formatDate(nextDate);

  const lastDateStr = options.lastReviewDate;
  const isOverdue = Boolean(lastDateStr && lastDateStr < formatDate(baseDate));

  return {
    nextReviewDate,
    reviewCount: nextCount,
    intervalDays,
    isOverdue,
  };
}

/**
 * Calculates aggregate practice statistics for LeetCode problem rows.
 */
export function calculateLeetCodeStats(
  rows: Array<{
    id?: string;
    title?: string;
    values?: Record<string, unknown>;
  }>,
  todayStr: string = formatDate(new Date())
): LeetCodeStats {
  const stats: LeetCodeStats = {
    total: rows.length,
    byDifficulty: {
      Easy: 0,
      Medium: 0,
      Hard: 0,
    },
    byStatus: {
      未開始: 0,
      練習中: 0,
      已掌握: 0,
      需重刷: 0,
    },
    dueCount: 0,
    masteredPercentage: 0,
  };

  for (const row of rows) {
    const vals = row.values || {};
    const diff = String(vals.難度 || '');
    if (diff === 'Easy' || diff === 'Medium' || diff === 'Hard') {
      stats.byDifficulty[diff]++;
    }

    const status = String(vals.狀態 || '未開始');
    if (
      status === '未開始' ||
      status === '練習中' ||
      status === '已掌握' ||
      status === '需重刷'
    ) {
      stats.byStatus[status]++;
    }

    const nextReview = typeof vals.下次複習 === 'string' ? vals.下次複習 : '';
    if (status !== '未開始' && nextReview && nextReview <= todayStr) {
      stats.dueCount++;
    }
  }

  if (stats.total > 0) {
    stats.masteredPercentage = Math.round(
      (stats.byStatus.已掌握 / stats.total) * 100
    );
  }

  return stats;
}
