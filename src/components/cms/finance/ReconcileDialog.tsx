import { X } from 'lucide-react';
import { useEffect, useState } from 'react';
import {
  cleanAmount,
  DECIMALS,
  dayText,
  type Entry,
  entryCategory,
  money,
  signedAmount,
} from '../finance-app-model';
import { wasQueued } from './finance-offline';
import type { Account } from './finance-types';
import { message, type useFinance } from './use-finance';

/** Ticks transactions until the cleared balance matches a statement. */
export function ReconcileDialog({
  account,
  call,
  onClose,
  onDone,
  onError,
}: {
  account: Account;
  call: ReturnType<typeof useFinance>;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (error: string) => void;
}) {
  const [date, setDate] = useState(dayText(new Date()));
  const [statement, setStatement] = useState('');
  const [summary, setSummary] = useState<{
    cleared: number;
    entries: Entry[];
    history: { id: string; date: string; balance: number }[];
  }>();
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: local means reload
  useEffect(() => {
    if (!date) return;
    call<NonNullable<typeof summary>>('/reconcile', undefined, {
      accountId: account.id,
      date,
    })
      .then(setSummary)
      .catch((reason) => onError(message(reason)));
  }, [call, account.id, date, local]);
  const cleanStatement = statement.trim().startsWith('-')
    ? `-${cleanAmount(statement.trim().slice(1), account.currency)}`
    : cleanAmount(statement, account.currency);
  const target =
    cleanStatement && cleanStatement !== '-'
      ? Math.round(
          Number(cleanStatement) * 10 ** (DECIMALS[account.currency] ?? 2)
        )
      : null;
  const difference =
    summary && target !== null ? target - summary.cleared : null;
  const toggle = async (entry: Entry) => {
    try {
      const result = await call('/transactions/status', {
        ids: [entry.id],
        status: entry.status === 'cleared' ? 'uncleared' : 'cleared',
      });
      // A queued mark can't show yet: the list comes from the server.
      if (wasQueued(result))
        onError('離線：結清標記會在連線後送出，對帳數字之後才會更新');
      setLocal((n) => n + 1);
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <div className="fin-dialog-backdrop">
      <div
        className="fin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`對帳 ${account.name}`}
      >
        <header>
          <h2>對帳：{account.name}</h2>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="fin-dialog-grid">
          <label>
            對帳單日期
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
          <label>
            對帳單餘額（{account.currency}）
            <input
              inputMode="decimal"
              value={statement}
              onChange={(event) => setStatement(event.target.value)}
            />
          </label>
        </div>
        {summary && (
          <>
            <p className="fin-reconcile-numbers" role="status">
              已結清餘額{' '}
              <strong>{money(summary.cleared, account.currency)}</strong>
              {difference !== null && (
                <>
                  {' · 差額 '}
                  <strong className={difference ? 'fin-out' : 'fin-in'}>
                    {money(difference, account.currency)}
                  </strong>
                </>
              )}
            </p>
            {summary.entries.length ? (
              <ul className="fin-reconcile-list" aria-label="尚未核對的交易">
                {summary.entries.map((entry) => (
                  <li key={entry.id}>
                    <label className="fin-check">
                      <input
                        type="checkbox"
                        aria-label={`已結清 ${entry.date} ${entry.payee || entryCategory(entry)}`}
                        checked={entry.status === 'cleared'}
                        onChange={() => void toggle(entry)}
                      />
                      <span>{entry.date}</span>
                      <span>{entry.payee || entryCategory(entry)}</span>
                    </label>
                    <span
                      className={
                        signedAmount(entry, account.id) < 0
                          ? 'fin-out'
                          : 'fin-in'
                      }
                    >
                      {money(
                        signedAmount(entry, account.id),
                        entry.toAccountId === account.id && entry.toCurrency
                          ? entry.toCurrency
                          : entry.currency
                      )}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fin-muted">這個日期以前沒有尚未核對的交易。</p>
            )}
            {summary.history.length > 0 && (
              <p className="fin-muted">
                上次對帳：{summary.history[0].date}（
                {money(summary.history[0].balance, account.currency)}）
              </p>
            )}
          </>
        )}
        <footer>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="fin-primary"
            disabled={difference !== 0}
            onClick={async () => {
              try {
                const result = await call<{ reconciled: number }>(
                  '/reconcile',
                  {
                    accountId: account.id,
                    date,
                    balance: cleanStatement,
                  }
                );
                onDone(`對帳完成：${result.reconciled} 筆標為已核對`);
              } catch (reason) {
                onError(message(reason));
              }
            }}
          >
            完成對帳
          </button>
        </footer>
      </div>
    </div>
  );
}
