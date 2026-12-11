import { expect, test } from 'vitest';
import { type Goal, goalStatus } from './goals';

const goal = (extra: Partial<Goal>): Goal => ({
  id: 'g',
  name: '日本旅行',
  currency: 'TWD',
  target: 6_000_000,
  targetDate: '2027-06-30',
  accountId: null,
  saved: 0,
  archived: 0,
  progress: 1_200_000,
  ...extra,
});

test('progress and the monthly amount to finish on time', () => {
  expect(goalStatus(goal({}), '2026-12-11')).toEqual({
    percent: 20,
    remaining: 4_800_000,
    done: false,
    monthsLeft: 6,
    monthly: 800_000,
    late: false,
  });
  // Rounds the monthly amount up so it reaches the target.
  expect(
    goalStatus(goal({ progress: 0, target: 100 }), '2026-12-11').monthly
  ).toBe(17);
  // Day of month not reached yet: one month fewer.
  expect(
    goalStatus(goal({ targetDate: '2027-01-05' }), '2026-12-11').monthsLeft
  ).toBe(0);
  expect(
    goalStatus(goal({ targetDate: '2027-01-05' }), '2026-12-11').monthly
  ).toBe(4_800_000);
});

test('done, late and undated goals', () => {
  expect(goalStatus(goal({ progress: 7_000_000 }), '2026-12-11')).toMatchObject(
    {
      percent: 100,
      remaining: 0,
      done: true,
      monthly: null,
    }
  );
  expect(
    goalStatus(goal({ targetDate: '2026-12-01' }), '2026-12-11')
  ).toMatchObject({
    late: true,
    monthly: null,
  });
  expect(goalStatus(goal({ targetDate: '' }), '2026-12-11')).toMatchObject({
    monthsLeft: null,
    monthly: null,
    late: false,
  });
  expect(goalStatus(goal({ progress: -5 }), '2026-12-11').percent).toBe(0);
});
