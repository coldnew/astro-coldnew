import { useEffect, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { amountText, dayText, type Entry, money } from '../finance-app-model';
import type { Shared } from './finance-types';
import { addDays } from './month';
import { detectRecurring } from './recurring';
import type { Schedule } from './schedules';
import { message } from './use-finance';

/** Kept in this browser: suggestions the user chose to ignore. */
const ignoredKey = (workspace: string) => `fin-recurring-ignored:${workspace}`;
const readIgnored = (workspace: string): string[] => {
  try {
    const value = JSON.parse(
      localStorage.getItem(ignoredKey(workspace)) ?? '[]'
    );
    return Array.isArray(value) ? value.map(String) : [];
  } catch {
    return [];
  }
};

/**
 * Repeating payments found in the last months that have no schedule yet,
 * each ready to become one.
 */
export function RecurringSuggestions({
  workspace,
  overview,
  call,
  version,
  schedules,
  onCreated,
  onError,
}: Pick<Shared, 'workspace' | 'overview' | 'call' | 'version' | 'onError'> & {
  schedules: Schedule[];
  onCreated: (text: string) => void;
}) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [ignored, setIgnored] = useState(() => readIgnored(workspace));
  const today = dayText(new Date());
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    call<{ entries: Entry[] }>('/transactions', undefined, {
      from: addDays(today, -200),
      to: today,
      limit: '5000',
    })
      .then((data) => setEntries(data.entries))
      .catch(() => {});
  }, [call, version, today]);
  const suggestions = detectRecurring(entries, schedules, today).filter(
    (item) => !ignored.includes(item.key)
  );
  if (!suggestions.length) return null;
  const accountName = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  const ignore = (key: string) => {
    const next = [...ignored, key];
    setIgnored(next);
    try {
      localStorage.setItem(ignoredKey(workspace), JSON.stringify(next));
    } catch {
      // Private mode: ignored for this visit only.
    }
  };
  return (
    <section className="fin-recurring" aria-labelledby="fin-recurring-title">
      <h2 id="fin-recurring-title">偵測到的固定收支</h2>
      <p className="fin-muted">
        這些交易每月或每週重複出現，但還沒有排程。加入後會出現在帳單、月曆與現金流預測。
      </p>
      <ul className="fin-recent" aria-label="固定收支建議">
        {suggestions.map((item) => (
          <li key={item.key}>
            <span>
              <strong>{item.payee}</strong>
              <small>
                {item.frequency === 'month' ? '每月' : '每週'} ·{' '}
                {accountName(item.accountId)}
                {item.category ? ` · ${item.category}` : ''} · 已出現{' '}
                {item.count} 次 · 下次 {item.next}
              </small>
            </span>
            <span className="fin-recurring-actions">
              <span className={item.kind === 'income' ? 'fin-in' : ''}>
                {item.varies ? '約 ' : ''}
                {money(
                  item.kind === 'expense' ? -item.amount : item.amount,
                  item.currency
                )}
              </span>
              <button
                type="button"
                className="fin-primary"
                aria-label={`把 ${item.payee} 加入排程`}
                onClick={async () => {
                  try {
                    await call('/schedules', {
                      id: uniqueId(),
                      kind: item.kind,
                      payee: item.payee,
                      category: item.category,
                      memo: '',
                      accountId: item.accountId,
                      toAccountId: null,
                      amount: amountText(item.amount, item.currency),
                      frequency: item.frequency,
                      interval: 1,
                      startDate: item.next,
                      endDate: '',
                      autoPost: false,
                    });
                    onCreated(`已將「${item.payee}」加入排程`);
                  } catch (reason) {
                    onError(message(reason));
                  }
                }}
              >
                加入排程
              </button>
              <button
                type="button"
                aria-label={`忽略 ${item.payee}`}
                onClick={() => ignore(item.key)}
              >
                忽略
              </button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
