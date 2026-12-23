import { Paperclip } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  type Entry,
  entryCategory,
  money,
  signedAmount,
} from './finance-app-model';

/**
 * Transactions linked to this note (recorded from it, or linked in the
 * finance app), like Notion's linked database at the bottom of a page.
 * Hidden when there are none.
 */
export function PageTransactions({
  path,
  refreshKey,
  workspaceId,
}: {
  path: string;
  refreshKey: string;
  workspaceId: string;
}) {
  const [state, setState] = useState<{ path: string; entries: Entry[] }>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: refreshKey re-reads after saves
  useEffect(() => {
    const controller = new AbortController();
    fetch(
      `/api/workspace/finance/transactions?${new URLSearchParams({ path, linked: '1', limit: '200' })}`,
      { cache: 'no-store', signal: controller.signal }
    )
      .then((response) => (response.ok ? response.json() : null))
      .then((data) => {
        if (data && !controller.signal.aborted)
          setState({ path, entries: data.entries });
      })
      .catch(() => {});
    return () => controller.abort();
  }, [path, refreshKey]);
  if (!state || state.path !== path || !state.entries.length) return null;
  const totals = state.entries.reduce<Record<string, number>>((sum, entry) => {
    sum[entry.currency] = (sum[entry.currency] ?? 0) + signedAmount(entry);
    return sum;
  }, {});
  return (
    <section className="cms-page-transactions" aria-label="相關收支">
      <details open>
        <summary>
          {state.entries.length} 筆相關收支
          <small>
            {Object.entries(totals)
              .map(([currency, amount]) => money(amount, currency))
              .join(' · ')}
          </small>
        </summary>
        <ul>
          {state.entries.map((entry) => (
            <li key={entry.id}>
              <span>{entry.date}</span>
              <span>
                {entry.payee || entryCategory(entry)}
                <small> {entryCategory(entry)}</small>
                {entry.receipts?.length ? (
                  <Paperclip size={12} aria-label="有收據" />
                ) : null}
              </span>
              <span
                className={
                  signedAmount(entry) < 0 ? 'cms-amount-out' : 'cms-amount-in'
                }
              >
                {money(signedAmount(entry) || entry.amount, entry.currency)}
              </span>
            </li>
          ))}
        </ul>
        <a
          href={`/finance?${new URLSearchParams({ workspace: workspaceId, view: 'finance', tab: 'transactions' })}`}
        >
          在理財中查看
        </a>
      </details>
    </section>
  );
}
