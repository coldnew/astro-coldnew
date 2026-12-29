import type { Account } from './finance/finance-types';
import { financeRequest } from './finance/use-finance';
import { dayText, money } from './finance-app-model';
import { nativeApp } from './offline-photos';

/** One upcoming bill, as GET /api/workspace/finance/schedules returns it. */
type Occurrence = {
  scheduleId: string;
  date: string;
  status: 'overdue' | 'due' | 'upcoming';
  kind: string;
  payee: string;
  category: string;
  accountId: string;
  amount: number;
  currency: string;
};

/** What the iPhone app schedules: a notification the day before `date`. */
export type BillReminder = {
  id: string;
  date: string;
  title: string;
  body: string;
};

/**
 * The reminders for bills from tomorrow on: income is not a charge, and a
 * bill due today or overdue is already on the 即將到期 list.
 */
export function billReminders(
  upcoming: Occurrence[],
  accounts: Pick<Account, 'id' | 'name'>[],
  today: string
): BillReminder[] {
  const name = new Map(accounts.map((item) => [item.id, item.name]));
  return upcoming
    .filter((item) => item.kind !== 'income' && item.date > today)
    .map((item) => ({
      id: `${item.scheduleId}:${item.date}`,
      date: item.date,
      title: `明天扣款：${item.payee || item.category || '排程'}`,
      body: `${money(Math.abs(item.amount), item.currency)}，從「${name.get(item.accountId) ?? '未知帳戶'}」扣`,
    }));
}

let last = 0;

/**
 * In the iPhone app, hands the next 35 days of bills from every finance
 * workspace to the app, which replaces its scheduled notifications. Runs at
 * most once an hour; a failure only leaves the previous reminders in place.
 */
export async function syncBillReminders(now = Date.now()) {
  const app = nativeApp();
  if (!app || now - last < 3_600_000) return;
  try {
    const response = await fetch('/api/workspace/workspaces', {
      cache: 'no-store',
    });
    // Logged out: try again on the next return to the app.
    if (!response.ok) return;
    const { workspaces = [] } = (await response.json()) as {
      workspaces?: { id: string; features?: string[] }[];
    };
    const items: BillReminder[] = [];
    for (const workspace of workspaces) {
      if (!workspace.features?.includes('finance')) continue;
      const [{ upcoming }, { accounts }] = await Promise.all([
        financeRequest<{ upcoming: Occurrence[] }>(
          workspace.id,
          '/schedules',
          undefined,
          { days: '35' }
        ),
        financeRequest<{ accounts: Account[] }>(workspace.id, '/overview'),
      ]);
      items.push(...billReminders(upcoming, accounts, dayText(new Date())));
    }
    await app.postMessage({ type: 'billReminders', items });
    last = now;
  } catch {
    // Offline or logged out: keep what was scheduled last time; retry next time.
  }
}
