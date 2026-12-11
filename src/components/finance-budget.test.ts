import { expect, test } from 'vitest';
import { budgetRatio, NEAR_BUDGET } from './FinanceBudget';

test('budget usage: share used, overspent, and spending with nothing left', () => {
  expect(budgetRatio({ available: 1000, spent: 900 })).toBe(0.9);
  expect(budgetRatio({ available: 1000, spent: 900 }) > NEAR_BUDGET).toBe(true);
  expect(budgetRatio({ available: 1000, spent: 1200 })).toBe(1.2);
  expect(budgetRatio({ available: 0, spent: 1 })).toBeGreaterThan(1);
  expect(budgetRatio({ available: 0, spent: 0 })).toBe(0);
  expect(budgetRatio({ available: -50, spent: 0 })).toBe(0);
});
