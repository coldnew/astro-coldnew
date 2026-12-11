export type Goal = {
  id: string;
  name: string;
  currency: string;
  target: number;
  /** `YYYY-MM-DD`, or empty when the goal has no date. */
  targetDate: string;
  accountId: string | null;
  saved: number;
  archived: number;
  /** The linked account's balance, or the amount saved by hand. */
  progress: number;
};

export type GoalStatus = {
  percent: number;
  remaining: number;
  done: boolean;
  /** Whole months from `today` to the target date; null without a date. */
  monthsLeft: number | null;
  /** Amount to set aside each month to reach the target on time. */
  monthly: number | null;
  /** The date passed before the target was reached. */
  late: boolean;
};

const parts = (day: string) => day.split('-').map(Number);

/** How far along a goal is and what it needs per month to finish on time. */
export function goalStatus(goal: Goal, today: string): GoalStatus {
  const remaining = Math.max(goal.target - goal.progress, 0);
  const done = remaining === 0;
  const percent = Math.min(
    100,
    Math.floor((Math.max(goal.progress, 0) / goal.target) * 100)
  );
  if (!goal.targetDate)
    return {
      percent,
      remaining,
      done,
      monthsLeft: null,
      monthly: null,
      late: false,
    };
  const [y, m, d] = parts(today);
  const [ty, tm, td] = parts(goal.targetDate);
  const months = Math.max((ty - y) * 12 + (tm - m) - (td < d ? 1 : 0), 0);
  const late = !done && goal.targetDate < today;
  return {
    percent,
    remaining,
    done,
    monthsLeft: months,
    // With less than a month left, the rest is due now.
    monthly: done || late ? null : Math.ceil(remaining / Math.max(months, 1)),
    late,
  };
}
