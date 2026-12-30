import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { uniqueId } from '../browser-utils';
import { type Entry, entryCategory, money } from '../finance-app-model';
import { ask } from './ask';
import { BillCalendar } from './BillCalendar';
import { unreachable } from './finance-offline';
import type { Shared } from './finance-types';
import { addDays } from './month';
import { RecurringSuggestions } from './RecurringSuggestions';
import { ScheduleEditor } from './ScheduleEditor';
import { frequencyLabel, type Occurrence, type Schedule } from './schedules';
import { message } from './use-finance';

/** Bills and other repeating transactions: what is due, and the rules. */
export function BillsTab({
  workspace,
  overview,
  call,
  version,
  onSaved,
  onError,
}: Shared) {
  const [data, setData] = useState<{
    schedules: Schedule[];
    upcoming: Occurrence[];
  }>();
  const [local, setLocal] = useState(0);
  const [linking, setLinking] = useState<Occurrence | null>(null);
  const [candidates, setCandidates] = useState<Entry[]>([]);
  const [editing, setEditing] = useState<Schedule | 'new' | null>(null);
  const ran = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    (async () => {
      // Opening the tab records auto-post bills that came due.
      if (!ran.current) {
        ran.current = true;
        // Offline this can't run; the list still opens, and it runs next time.
        const run = await call<{ posted: number }>('/schedules/run', {}).catch(
          (reason) => {
            if (!unreachable(reason)) throw reason;
            ran.current = false;
          }
        );
        if (run?.posted && live)
          onSaved(`已自動記錄 ${run.posted} 筆到期的排程`);
      }
      const next = await call<{
        schedules: Schedule[];
        upcoming: Occurrence[];
      }>('/schedules', undefined, { days: '30' });
      if (live) setData(next);
    })().catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, version, local]);
  const reload = (text: string) => {
    setLocal((n) => n + 1);
    onSaved(text);
  };
  const act = async (
    route: string,
    payload: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call(route, payload);
      reload(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const accountName = (id: string | null) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  const startLink = async (item: Occurrence) => {
    setLinking(item);
    const from = addDays(item.date, -20);
    const to = addDays(item.date, 20);
    try {
      const result = await call<{ entries: Entry[] }>(
        '/transactions',
        undefined,
        {
          accountId: item.accountId,
          from,
          to,
          kind: item.kind,
          limit: '100',
        }
      );
      // Same amount first.
      setCandidates(
        result.entries.sort(
          (a, b) =>
            Number(b.amount === item.amount) - Number(a.amount === item.amount)
        )
      );
    } catch (reason) {
      onError(message(reason));
    }
  };
  if (!data) return <p className="fin-muted">載入中…</p>;
  const groups: [Occurrence['status'], string][] = [
    ['overdue', '已逾期'],
    ['due', '今天到期'],
    ['upcoming', '未來 30 天'],
  ];
  return (
    <div className="fin-bills">
      <div className="fin-section-head">
        <h2>即將到期</h2>
        <button
          type="button"
          className="fin-primary"
          onClick={() => setEditing('new')}
        >
          <Plus size={15} aria-hidden="true" /> 新增帳單／排程
        </button>
      </div>
      {data.upcoming.length === 0 ? (
        <p className="fin-empty">
          {data.schedules.length
            ? '未來 30 天沒有到期的帳單。'
            : '還沒有排程。房租、訂閱、薪資等固定收支可以設成排程，到期時一鍵記錄。'}
        </p>
      ) : (
        groups.map(([status, label]) => {
          const items = data.upcoming.filter((item) => item.status === status);
          if (!items.length) return null;
          return (
            <section
              key={status}
              aria-label={label}
              className={`fin-due ${status}`}
            >
              <h3>{label}</h3>
              <ul>
                {items.map((item) => (
                  <li
                    key={`${item.scheduleId}-${item.date}`}
                    aria-label={`${item.date} ${item.payee}`}
                  >
                    <span className="fin-due-date">{item.date}</span>
                    <span className="fin-due-main">
                      <strong>{item.payee || item.category || '轉帳'}</strong>
                      <small>
                        {item.kind === 'transfer'
                          ? `${accountName(item.accountId)} → ${accountName(item.toAccountId)}`
                          : `${item.category} · ${accountName(item.accountId)}`}
                      </small>
                    </span>
                    <span
                      className={
                        item.kind === 'income'
                          ? 'fin-in'
                          : item.kind === 'expense'
                            ? 'fin-out'
                            : ''
                      }
                    >
                      {money(
                        item.kind === 'expense' ? -item.amount : item.amount,
                        item.currency
                      )}
                    </span>
                    <span className="fin-category-actions">
                      <button
                        type="button"
                        className="fin-primary"
                        onClick={() =>
                          void act(
                            '/schedules/post',
                            { scheduleId: item.scheduleId, date: item.date },
                            `已記錄「${item.payee || item.category}」${item.date}`
                          )
                        }
                      >
                        記錄
                      </button>
                      <button
                        type="button"
                        onClick={() => void startLink(item)}
                      >
                        已付款…
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void act(
                            '/schedules/settle',
                            { scheduleId: item.scheduleId, date: item.date },
                            `已略過 ${item.date}`
                          )
                        }
                      >
                        略過
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
      {linking && (
        <div className="fin-dialog-backdrop">
          <div
            className="fin-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="選擇已付款的交易"
          >
            <header>
              <h2>
                {linking.payee || linking.category} {linking.date}{' '}
                用哪一筆付的？
              </h2>
              <button
                type="button"
                aria-label="關閉"
                onClick={() => setLinking(null)}
              >
                <X size={16} aria-hidden="true" />
              </button>
            </header>
            {candidates.length ? (
              <ul className="fin-recent">
                {candidates.map((entry) => (
                  <li key={entry.id}>
                    <span>
                      <strong>{entry.payee || entryCategory(entry)}</strong>
                      <small>
                        {entry.date} · {entryCategory(entry)}
                      </small>
                    </span>
                    <span>{money(entry.amount, entry.currency)}</span>
                    <button
                      type="button"
                      onClick={async () => {
                        const item = linking;
                        setLinking(null);
                        await act(
                          '/schedules/settle',
                          {
                            scheduleId: item.scheduleId,
                            date: item.date,
                            transactionId: entry.id,
                          },
                          `已對應到 ${entry.date} 的交易`
                        );
                      }}
                    >
                      選這筆
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="fin-muted">
                前後 20 天內沒有同帳戶、同類型的交易。
              </p>
            )}
          </div>
        </div>
      )}
      <RecurringSuggestions
        workspace={workspace}
        overview={overview}
        call={call}
        version={version + local}
        schedules={data.schedules}
        onCreated={reload}
        onError={onError}
      />
      {data.schedules.length > 0 && (
        <BillCalendar call={call} version={version + local} onError={onError} />
      )}
      <h2>排程</h2>
      {data.schedules.length ? (
        <ul className="fin-account-rows">
          {data.schedules.map((row) => (
            <li key={row.id} className={row.active ? '' : 'fin-paused'}>
              <span className="fin-account-main">
                <span>
                  <strong>{row.payee || row.category || '轉帳'}</strong>
                  <small>
                    {frequencyLabel(row.frequency, row.interval)} ·{' '}
                    {accountName(row.accountId)}
                    {row.next ? ` · 下次 ${row.next}` : ' · 已結束'}
                    {row.autoPost ? ' · 自動記錄' : ''}
                    {row.active ? '' : ' · 已暫停'}
                  </small>
                </span>
                <span
                  className={
                    row.kind === 'expense'
                      ? 'fin-out'
                      : row.kind === 'income'
                        ? 'fin-in'
                        : ''
                  }
                >
                  {money(
                    row.kind === 'expense' ? -row.amount : row.amount,
                    row.currency
                  )}
                </span>
              </span>
              <button
                type="button"
                aria-label={`編輯排程 ${row.payee}`}
                onClick={() => setEditing(row)}
              >
                <Pencil size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  void act(
                    '/schedules/update',
                    { id: row.id, active: !row.active },
                    row.active ? '已暫停排程' : '已恢復排程'
                  )
                }
              >
                {row.active ? '暫停' : '恢復'}
              </button>
              <button
                type="button"
                className="fin-danger"
                aria-label={`刪除排程 ${row.payee}`}
                onClick={async () => {
                  if (
                    await ask(
                      `刪除排程「${row.payee || row.category}」？已記錄的交易會保留。`,
                      '刪除',
                      true
                    )
                  )
                    void act('/schedules/delete', { id: row.id }, '已刪除排程');
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="fin-muted">還沒有排程。</p>
      )}
      {editing && (
        <ScheduleEditor
          schedule={editing === 'new' ? null : editing}
          overview={overview}
          onClose={() => setEditing(null)}
          onSave={async (payload) => {
            try {
              if (editing === 'new')
                await call('/schedules', { id: uniqueId(), ...payload });
              else
                await call('/schedules/update', { id: editing.id, ...payload });
              setEditing(null);
              reload(editing === 'new' ? '已新增排程' : '已更新排程');
            } catch (reason) {
              onError(message(reason));
            }
          }}
        />
      )}
    </div>
  );
}
