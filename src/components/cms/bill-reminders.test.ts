import { describe, expect, it } from 'vitest';
import { billReminders } from './bill-reminders';
import { money } from './finance-app-model';

const amount = money(39000, 'TWD');

const bill = (fields: Record<string, unknown>) => ({
  scheduleId: 's1',
  date: '2026-12-30',
  status: 'upcoming' as const,
  kind: 'expense',
  payee: 'Netflix',
  category: '娛樂',
  accountId: 'card',
  amount: -39000,
  currency: 'TWD',
  ...fields,
});

describe('billReminders', () => {
  it('names the payee, amount and card; skips income and today', () => {
    expect(
      billReminders(
        [
          bill({}),
          bill({ scheduleId: 's2', kind: 'income', payee: '薪水' }),
          bill({ scheduleId: 's3', date: '2026-12-29' }),
          bill({ scheduleId: 's4', payee: '', accountId: 'gone' }),
        ],
        [{ id: 'card', name: '國泰卡' }],
        '2026-12-29'
      )
    ).toEqual([
      {
        id: 's1:2026-12-30',
        date: '2026-12-30',
        title: '明天扣款：Netflix',
        body: `${amount}，從「國泰卡」扣`,
      },
      {
        id: 's4:2026-12-30',
        date: '2026-12-30',
        title: '明天扣款：娛樂',
        body: `${amount}，從「未知帳戶」扣`,
      },
    ]);
  });
});
