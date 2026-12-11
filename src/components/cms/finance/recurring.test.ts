import { expect, test } from 'vitest';
import type { Entry } from '../finance-app-model';
import { detectRecurring } from './recurring';

let n = 0;
const entry = (date: string, extra: Partial<Entry> = {}): Entry => ({
  id: `e${n++}`,
  kind: 'expense',
  date,
  payee: 'Netflix',
  category: '娛樂',
  memo: '',
  tags: '',
  status: 'cleared',
  revision: 1,
  deleted: 0,
  accountId: 'card',
  toAccountId: null,
  currency: 'TWD',
  amount: 39000,
  splits: [],
  pageId: '',
  ...extra,
});

test('a monthly payment becomes a suggestion with its next date', () => {
  const found = detectRecurring(
    [entry('2026-09-05'), entry('2026-10-05'), entry('2026-11-05')],
    [],
    '2026-11-20'
  );
  expect(found).toEqual([
    {
      key: 'expense|card|Netflix',
      kind: 'expense',
      payee: 'Netflix',
      category: '娛樂',
      accountId: 'card',
      currency: 'TWD',
      amount: 39000,
      varies: false,
      frequency: 'month',
      next: '2026-12-05',
      count: 3,
      last: '2026-11-05',
    },
  ]);
});

test('weekly, month-end days and amounts that vary a little', () => {
  const gym = ['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'].map(
    (date) => entry(date, { payee: '健身房', amount: 50000 })
  );
  const phone = [
    entry('2026-08-31', { payee: '電信', amount: 50000 }),
    entry('2026-09-30', { payee: '電信', amount: 52000 }),
    entry('2026-10-31', { payee: '電信', amount: 49900 }),
  ];
  const found = detectRecurring([...gym, ...phone], [], '2026-11-25');
  expect(found.map((s) => [s.payee, s.frequency, s.next, s.varies])).toEqual([
    ['健身房', 'week', '2026-11-30', false],
    ['電信', 'month', '2026-11-30', true],
  ]);
});

test('skips scheduled, irregular, stopped, varying and too few', () => {
  const months = ['2026-09-05', '2026-10-05', '2026-11-05'];
  const found = detectRecurring(
    [
      ...months.map((date) => entry(date)),
      // Already a schedule.
      ...months.map((date) => entry(date, { payee: '房租' })),
      // Irregular gaps.
      ...['2026-09-01', '2026-09-20', '2026-11-05'].map((date) =>
        entry(date, { payee: '餐廳' })
      ),
      // Amount far from the latest.
      ...months.map((date, i) =>
        entry(date, { payee: '電費', amount: i === 2 ? 300000 : 100000 })
      ),
      // Only twice.
      ...months.slice(1).map((date) => entry(date, { payee: '訂閱' })),
      // Deleted ones do not count.
      ...months.map((date) => entry(date, { payee: '已刪', deleted: 1 })),
      // Transfers are not bills.
      ...months.map((date) => entry(date, { payee: '儲蓄', kind: 'transfer' })),
    ],
    [{ kind: 'expense', accountId: 'card', payee: '房租' }],
    '2026-11-20'
  );
  expect(found.map((s) => s.payee)).toEqual(['Netflix']);
  // Stopped: nothing since a whole period after the expected date.
  expect(
    detectRecurring(
      months.map((date) => entry(date)),
      [],
      '2027-01-10'
    )
  ).toEqual([]);
});

test('a payment more than a week late moves the start to the next period', () => {
  const [found] = detectRecurring(
    ['2026-08-05', '2026-09-05', '2026-10-05'].map((date) => entry(date)),
    [],
    '2026-11-20'
  );
  expect(found.next).toBe('2026-12-05');
  const [onTime] = detectRecurring(
    ['2026-08-05', '2026-09-05', '2026-10-05'].map((date) => entry(date)),
    [],
    '2026-11-10'
  );
  expect(onTime.next).toBe('2026-11-05');
});
