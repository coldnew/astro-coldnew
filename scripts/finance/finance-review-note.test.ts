import { expect, it } from 'vitest';
import { reviewMarkdown, reviewTitle } from './finance-review-note.mjs';

it('writes a review as a note', () => {
  expect(reviewTitle('2026-11')).toBe('2026 年 11 月理財回顧');
  expect(reviewTitle('2026')).toBe('2026 年理財回顧');
  const text = reviewMarkdown({
    period: 'month',
    at: '2026-11',
    currency: 'TWD',
    total: 1487400,
    previous: 1244600,
    income: 5000000,
    categories: [
      { category: '購物', amount: 572600, share: 38.5, previous: 300000 },
    ],
    checks: [
      {
        message: '「購物」占 38.5%',
        payees: [{ payee: '家樂福', amount: 300000 }],
      },
    ],
  });
  expect(text).toContain(
    '支出 **TWD 14,874.00**（上個月 TWD 12,446.00，多 20%）'
  );
  expect(text).toContain('| 購物 | TWD 5,726.00 | 38.5% | TWD 3,000.00 |');
  expect(text).toContain('  - 主要對象：家樂福 TWD 3,000.00');
  expect(text).toContain('## 我的想法');
});
