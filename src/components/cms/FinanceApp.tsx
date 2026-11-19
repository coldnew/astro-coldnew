import { Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import {
  type BudgetLine,
  type BudgetReport,
  FinanceBudget,
} from '../FinanceBudget';
import {
  CashflowChart,
  CategoryBars,
  type FinanceReport,
  NetWorthChart,
  reportCsv,
} from '../FinanceCharts';
import { uniqueId } from './browser-utils';
import { AccountsTab } from './finance/AccountsTab';
import { CategoriesTab } from './finance/CategoriesTab';
import type { Overview, Shared } from './finance/finance-types';
import { shiftMonth } from './finance/month';
import { OverviewTab } from './finance/OverviewTab';
import {
  FREQUENCIES,
  frequencyLabel,
  type Occurrence,
  type Schedule,
} from './finance/schedules';
import { TransactionsTab } from './finance/TransactionsTab';
import { message, useFinance } from './finance/use-finance';
import {
  amountText,
  cleanAmount,
  dayText,
  type Entry,
  entryCategory,
  money,
} from './finance-app-model';

export { frequencyLabel } from './finance/schedules';

export type FinanceTab =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'bills'
  | 'investments'
  | 'reports'
  | 'accounts'
  | 'categories';
const TABS: [FinanceTab, string][] = [
  ['overview', '總覽'],
  ['transactions', '交易'],
  ['budgets', '預算'],
  ['bills', '帳單'],
  ['investments', '投資'],
  ['reports', '報表'],
  ['accounts', '帳戶'],
  ['categories', '分類'],
];
export const FINANCE_TABS: FinanceTab[] = TABS.map(([key]) => key);

/**
 * The finance app: a full page like the Library or Tasks, for one
 * workspace's ledger (accounts, transactions, categories).
 */
export function FinanceApp({
  workspaceId,
  workspaceName,
  tab,
  onTab,
  onOpenPage,
  focusEntry = 0,
}: {
  workspaceId: string;
  workspaceName: string;
  tab: FinanceTab;
  onTab: (tab: FinanceTab) => void;
  onOpenPage: (path: string) => void;
  /** Bumped by ⌘K「記一筆」to focus the quick entry. */
  focusEntry?: number;
}) {
  const call = useFinance(workspaceId);
  const [overview, setOverview] = useState<Overview>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const [version, setVersion] = useState(0);
  const [accountFilter, setAccountFilter] = useState('');
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    let live = true;
    call<Overview>('/overview')
      .then((data) => {
        if (live) {
          setOverview(data);
          setError('');
        }
      })
      .catch((reason) => live && setError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, version]);
  const saved = (text: string) => {
    setStatus(text);
    reload();
  };
  if (!overview)
    return (
      <section className="fin-app" aria-label="理財">
        {error ? (
          <p className="fin-error" role="alert">
            {error}
          </p>
        ) : (
          <p className="fin-muted">載入中…</p>
        )}
      </section>
    );
  const shared = {
    overview,
    call,
    onSaved: saved,
    onError: setError,
    version,
    workspace: workspaceId,
  };
  return (
    <section className="fin-app" aria-label="理財">
      <header className="fin-app-header">
        <h1>理財</h1>
        <span className="fin-muted">{workspaceName}</span>
      </header>
      <div className="fin-tabs" role="tablist" aria-label="理財分頁">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => onTab(key)}
          >
            {label}
          </button>
        ))}
      </div>
      {(error || status) && (
        <p
          className={error ? 'fin-error' : 'fin-status'}
          role={error ? 'alert' : 'status'}
        >
          {error || status}
          <button
            type="button"
            aria-label="關閉訊息"
            onClick={() => {
              setError('');
              setStatus('');
            }}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </p>
      )}
      {tab === 'overview' && (
        <OverviewTab
          {...shared}
          focusEntry={focusEntry}
          onOpenPage={onOpenPage}
          onShowAccount={(id) => {
            setAccountFilter(id);
            onTab('transactions');
          }}
          onShowBills={() => onTab('bills')}
        />
      )}
      {tab === 'transactions' && (
        <TransactionsTab
          {...shared}
          accountFilter={accountFilter}
          onAccountFilter={setAccountFilter}
          onOpenPage={onOpenPage}
        />
      )}
      {tab === 'accounts' && (
        <AccountsTab
          {...shared}
          onShowAccount={(id) => {
            setAccountFilter(id);
            onTab('transactions');
          }}
        />
      )}
      {tab === 'budgets' && <BudgetsTab {...shared} />}
      {tab === 'bills' && <BillsTab {...shared} />}
      {tab === 'investments' && <InvestmentsTab {...shared} />}
      {tab === 'reports' && <ReportsTab {...shared} />}
      {tab === 'categories' && <CategoriesTab {...shared} />}
    </section>
  );
}

/** Monthly budgets per category: progress, rollover and month overrides. */
function BudgetsTab({ overview, call, version, onSaved, onError }: Shared) {
  const today = dayText(new Date()).slice(0, 7);
  const [month, setMonth] = useState(today);
  const currencies = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ];
  const [currency, setCurrency] = useState(currencies[0] ?? 'TWD');
  const [report, setReport] = useState<BudgetReport>();
  const [local, setLocal] = useState(0);
  const [form, setForm] = useState({
    category: '',
    amount: '',
    rollover: false,
    only: false,
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    call<BudgetReport>('/budgets', undefined, { month, currency })
      .then((data) => live && setReport(data))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, month, currency, version, local]);
  const save = async (payload: Record<string, unknown>, text: string) => {
    try {
      await call('/budgets', { currency, ...payload });
      setLocal((n) => n + 1);
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const amount = cleanAmount(form.amount, currency);
    if (!amount) return onError('請輸入預算金額');
    const category =
      form.category.trim() === '全部支出' ? '' : form.category.trim();
    await save(
      {
        category,
        amount,
        rollover: form.rollover,
        ...(form.only ? { month } : { since: month }),
      },
      `已設定「${category || '全部支出'}」的預算`
    );
    setForm({ category: '', amount: '', rollover: false, only: false });
  };
  const edit = async (line: BudgetLine, only: boolean) => {
    const value = window.prompt(
      only
        ? `「${line.category || '全部支出'}」${month} 這個月的預算`
        : `「${line.category || '全部支出'}」從 ${month} 起每月的預算`,
      amountText(line.amount, currency)
    );
    if (value === null) return;
    const amount = cleanAmount(value, currency);
    if (!amount) return onError('金額格式不正確');
    await save(
      {
        category: line.category,
        amount,
        ...(only ? { month } : { since: month }),
      },
      '已更新預算'
    );
  };
  const remove = async (line: BudgetLine) => {
    const id = line.override ? line.id : line.defaultId;
    if (!id) return;
    if (
      !window.confirm(
        line.override
          ? `移除「${line.category || '全部支出'}」${month} 的本月調整？`
          : `刪除「${line.category || '全部支出'}」的每月預算（含過去的金額紀錄）？`
      )
    )
      return;
    try {
      await call('/budgets/delete', { id });
      setLocal((n) => n + 1);
      onSaved('已刪除預算');
    } catch (reason) {
      onError(message(reason));
    }
  };
  const paths = overview.categories
    .filter((item) => item.kind === 'expense')
    .map((item) => item.path);
  return (
    <div className="fin-budgets">
      <div className="fin-filters">
        <button
          type="button"
          aria-label="上個月"
          onClick={() => setMonth(shiftMonth(month, -1))}
        >
          ‹
        </button>
        <input
          type="month"
          aria-label="預算月份"
          value={month}
          onChange={(event) =>
            event.target.value && setMonth(event.target.value)
          }
        />
        <button
          type="button"
          aria-label="下個月"
          onClick={() => setMonth(shiftMonth(month, 1))}
        >
          ›
        </button>
        {month !== today && (
          <button type="button" onClick={() => setMonth(today)}>
            本月
          </button>
        )}
        {currencies.length > 1 && (
          <select
            aria-label="預算幣別"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {currencies.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
      </div>
      <form className="fin-quick" aria-label="設定預算" onSubmit={submit}>
        <input
          aria-label="預算分類"
          placeholder="分類（或「全部支出」）"
          list="fin-budget-categories"
          value={form.category}
          onChange={(event) =>
            setForm({ ...form, category: event.target.value })
          }
        />
        <input
          aria-label="預算金額"
          inputMode="decimal"
          placeholder={`每月金額（${currency}）`}
          value={form.amount}
          onChange={(event) => setForm({ ...form, amount: event.target.value })}
        />
        <label className="fin-check">
          <input
            type="checkbox"
            checked={form.rollover}
            onChange={(event) =>
              setForm({ ...form, rollover: event.target.checked })
            }
          />
          結轉剩餘
        </label>
        <label className="fin-check">
          <input
            type="checkbox"
            checked={form.only}
            onChange={(event) =>
              setForm({ ...form, only: event.target.checked })
            }
          />
          只限 {month}
        </label>
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 設定預算
        </button>
        <datalist id="fin-budget-categories">
          <option value="全部支出" />
          {paths.map((path) => (
            <option key={path} value={path} />
          ))}
        </datalist>
      </form>
      {report && (
        <FinanceBudget
          report={report}
          actions={(line) => (
            <span className="fin-category-actions">
              <button type="button" onClick={() => void edit(line, false)}>
                調整每月金額
              </button>
              <button type="button" onClick={() => void edit(line, true)}>
                只調整本月
              </button>
              <button
                type="button"
                className="fin-danger"
                aria-label={`刪除預算 ${line.category || '全部支出'}`}
                onClick={() => void remove(line)}
              >
                <Trash2 size={13} aria-hidden="true" />
              </button>
            </span>
          )}
        />
      )}
      {report?.unbudgeted.length ? (
        <div className="fin-category-actions">
          {report.unbudgeted.map((item) => (
            <button
              key={item.category}
              type="button"
              onClick={() =>
                setForm({
                  ...form,
                  category: item.category,
                  amount: amountText(item.spent, currency),
                })
              }
            >
              為「{item.category}」設定預算
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** Bills and other repeating transactions: what is due, and the rules. */
function BillsTab({ overview, call, version, onSaved, onError }: Shared) {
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
        const { posted } = await call<{ posted: number }>('/schedules/run', {});
        if (posted && live) onSaved(`已自動記錄 ${posted} 筆到期的排程`);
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
    const day = new Date(`${item.date}T00:00:00`);
    const from = dayText(
      new Date(day.getFullYear(), day.getMonth(), day.getDate() - 20)
    );
    const to = dayText(
      new Date(day.getFullYear(), day.getMonth(), day.getDate() + 20)
    );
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
                onClick={() => {
                  if (
                    window.confirm(
                      `刪除排程「${row.payee || row.category}」？已記錄的交易會保留。`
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

function ScheduleEditor({
  schedule,
  overview,
  onClose,
  onSave,
}: {
  schedule: Schedule | null;
  overview: Overview;
  onClose: () => void;
  onSave: (payload: Record<string, unknown>) => Promise<void>;
}) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [form, setForm] = useState({
    kind: schedule?.kind ?? ('expense' as Entry['kind']),
    payee: schedule?.payee ?? '',
    category: schedule?.category ?? '',
    accountId: schedule?.accountId ?? open[0]?.id ?? '',
    toAccountId: schedule?.toAccountId ?? '',
    amount: schedule ? amountText(schedule.amount, schedule.currency) : '',
    frequency: schedule?.frequency ?? ('month' as Schedule['frequency']),
    interval: String(schedule?.interval ?? 1),
    startDate: schedule?.startDate ?? dayText(new Date()),
    endDate: schedule?.endDate ?? '',
    autoPost: Boolean(schedule?.autoPost),
    memo: schedule?.memo ?? '',
  });
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const currency =
    overview.accounts.find((item) => item.id === form.accountId)?.currency ??
    'TWD';
  return (
    <div className="fin-dialog-backdrop">
      <form
        className="fin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={schedule ? '編輯排程' : '新增排程'}
        onSubmit={(event) => {
          event.preventDefault();
          void onSave({
            ...form,
            amount: cleanAmount(form.amount, currency),
            interval: Number(form.interval),
            toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
            category: form.kind === 'transfer' ? '' : form.category,
          });
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header>
          <h2>{schedule ? '編輯排程' : '新增帳單／排程'}</h2>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="fin-dialog-grid">
          <label>
            類型
            <select
              value={form.kind}
              onChange={(event) =>
                set({ kind: event.target.value as Entry['kind'] })
              }
            >
              <option value="expense">支出</option>
              <option value="income">收入</option>
              <option value="transfer">轉帳</option>
            </select>
          </label>
          <label>
            對象
            <input
              value={form.payee}
              onChange={(event) => set({ payee: event.target.value })}
              placeholder="房東、Netflix、公司…"
            />
          </label>
          <label>
            金額（{currency}）
            <input
              inputMode="decimal"
              value={form.amount}
              onChange={(event) => set({ amount: event.target.value })}
            />
          </label>
          {form.kind !== 'transfer' && (
            <label>
              分類
              <input
                list={`fin-categories-${form.kind}`}
                value={form.category}
                onChange={(event) => set({ category: event.target.value })}
              />
            </label>
          )}
          <label>
            {form.kind === 'transfer' ? '轉出帳戶' : '帳戶'}
            <select
              value={form.accountId}
              onChange={(event) => set({ accountId: event.target.value })}
            >
              {open.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          {form.kind === 'transfer' && (
            <label>
              轉入帳戶
              <select
                value={form.toAccountId}
                onChange={(event) => set({ toAccountId: event.target.value })}
              >
                <option value="">選擇…</option>
                {open
                  .filter(
                    (item) =>
                      item.id !== form.accountId && item.currency === currency
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
            </label>
          )}
          <label>
            每
            <span className="fin-inline">
              <input
                aria-label="間隔"
                inputMode="numeric"
                value={form.interval}
                onChange={(event) => set({ interval: event.target.value })}
              />
              <select
                aria-label="週期"
                value={form.frequency}
                onChange={(event) =>
                  set({
                    frequency: event.target.value as Schedule['frequency'],
                  })
                }
              >
                {FREQUENCIES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </span>
          </label>
          <label>
            第一期
            <input
              type="date"
              value={form.startDate}
              onChange={(event) => set({ startDate: event.target.value })}
            />
          </label>
          <label>
            結束（可留白）
            <input
              type="date"
              value={form.endDate}
              onChange={(event) => set({ endDate: event.target.value })}
            />
          </label>
          <label className="fin-check fin-wide">
            <input
              type="checkbox"
              checked={form.autoPost}
              onChange={(event) => set({ autoPost: event.target.checked })}
            />
            到期時自動記錄（開啟理財時）
          </label>
          <label className="fin-wide">
            備註
            <input
              value={form.memo}
              onChange={(event) => set({ memo: event.target.value })}
            />
          </label>
        </div>
        <datalist id={`fin-categories-${form.kind}`}>
          {overview.categories
            .filter((item) => item.kind === form.kind)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
        <footer>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="fin-primary">
            儲存
          </button>
        </footer>
      </form>
    </div>
  );
}

type ReportPeriod = '12' | 'year' | 'last-year' | 'custom';
/** Cash flow, spending by category, payees and net worth over a period. */
function ReportsTab({ overview, call, version, onError }: Shared) {
  const now = new Date();
  const thisMonth = dayText(now).slice(0, 7);
  const [period, setPeriod] = useState<ReportPeriod>('12');
  const [custom, setCustom] = useState({
    from: shiftMonth(thisMonth, -5),
    to: thisMonth,
  });
  const currencies = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ];
  const [currency, setCurrency] = useState(currencies[0] ?? 'TWD');
  const [report, setReport] = useState<FinanceReport>();
  const [open, setOpen] = useState('');
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const year = now.getFullYear();
  const range =
    period === '12'
      ? { from: shiftMonth(thisMonth, -11), to: thisMonth }
      : period === 'year'
        ? { from: `${year}-01`, to: thisMonth }
        : period === 'last-year'
          ? { from: `${year - 1}-01`, to: `${year - 1}-12` }
          : custom;
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    if (!range.from || !range.to) return;
    let live = true;
    call<FinanceReport>('/reports', undefined, { ...range, currency })
      .then((data) => live && setReport(data))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, range.from, range.to, currency, version]);
  const download = () => {
    if (!report) return;
    const scale = currency === 'JPY' ? 1 : 100;
    const value = (minor: number) =>
      (minor / scale).toFixed(currency === 'JPY' ? 0 : 2);
    const rows: (string | number)[][] = [
      ['月份', '收入', '支出', '結餘', '淨資產'],
      ...report.months.map((m, i) => [
        m.month,
        value(m.income),
        value(m.expense),
        value(m.income - m.expense),
        value(report.netWorth[i]?.net ?? 0),
      ]),
      [],
      ['類型', '分類', '子分類', '金額'],
      ...(['expense', 'income'] as const).flatMap((type) =>
        report[type].flatMap((item) => [
          [
            type === 'expense' ? '支出' : '收入',
            item.category,
            '',
            value(item.amount),
          ],
          ...item.children.map((child) => [
            type === 'expense' ? '支出' : '收入',
            item.category,
            child.category,
            value(child.amount),
          ]),
        ])
      ),
    ];
    const link = document.createElement('a');
    link.href = URL.createObjectURL(
      new Blob([reportCsv(rows)], { type: 'text/csv' })
    );
    link.download = `理財報表-${report.from}-${report.to}-${currency}.csv`;
    link.click();
    URL.revokeObjectURL(link.href);
  };
  const totals = report?.months.reduce(
    (sum, m) => ({
      income: sum.income + m.income,
      expense: sum.expense + m.expense,
    }),
    { income: 0, expense: 0 }
  );
  return (
    <div className="fin-reports">
      <div className="fin-filters">
        <select
          aria-label="報表期間"
          value={period}
          onChange={(event) => setPeriod(event.target.value as ReportPeriod)}
        >
          <option value="12">近 12 個月</option>
          <option value="year">今年</option>
          <option value="last-year">去年</option>
          <option value="custom">自訂</option>
        </select>
        {period === 'custom' && (
          <>
            <input
              type="month"
              aria-label="開始月份"
              value={custom.from}
              onChange={(event) =>
                setCustom({ ...custom, from: event.target.value })
              }
            />
            <input
              type="month"
              aria-label="結束月份"
              value={custom.to}
              onChange={(event) =>
                setCustom({ ...custom, to: event.target.value })
              }
            />
          </>
        )}
        {currencies.length > 1 && (
          <select
            aria-label="報表幣別"
            value={currency}
            onChange={(event) => setCurrency(event.target.value)}
          >
            {currencies.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </select>
        )}
        <button type="button" onClick={download} disabled={!report}>
          匯出 CSV
        </button>
      </div>
      {report && totals && (
        <>
          <div className="fin-metric-group" role="group" aria-label="期間合計">
            <div>
              <span>收入</span>
              <strong className="fin-in">
                {money(totals.income, currency)}
              </strong>
            </div>
            <div>
              <span>支出</span>
              <strong className="fin-out">
                {money(totals.expense, currency)}
              </strong>
              <small>
                平均每月{' '}
                {money(
                  Math.round(totals.expense / report.months.length),
                  currency
                )}
              </small>
            </div>
            <div>
              <span>結餘</span>
              <strong>{money(totals.income - totals.expense, currency)}</strong>
              <small>
                儲蓄率{' '}
                {totals.income
                  ? Math.round(
                      ((totals.income - totals.expense) / totals.income) * 100
                    )
                  : 0}
                %
              </small>
            </div>
          </div>
          <section aria-labelledby="fin-cashflow-title">
            <h2 id="fin-cashflow-title">現金流</h2>
            <CashflowChart report={report} />
          </section>
          <div className="fin-columns">
            <section aria-labelledby="fin-category-title">
              <div className="fin-section-head">
                <h2 id="fin-category-title">分類</h2>
                <div className="fin-kinds" role="tablist" aria-label="分類報表">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={kind === 'expense'}
                    onClick={() => setKind('expense')}
                  >
                    支出
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={kind === 'income'}
                    onClick={() => setKind('income')}
                  >
                    收入
                  </button>
                </div>
              </div>
              <CategoryBars
                items={report[kind]}
                currency={currency}
                label={kind === 'expense' ? '支出分類' : '收入分類'}
                open={open}
                onOpen={setOpen}
              />
            </section>
            <section aria-labelledby="fin-payee-title">
              <h2 id="fin-payee-title">付款對象（支出前 10）</h2>
              <ol className="fin-payees">
                {report.payees.slice(0, 10).map((item) => (
                  <li key={item.payee}>
                    <span>{item.payee}</span>
                    <small>{item.count} 筆</small>
                    <span>{money(item.amount, currency)}</span>
                  </li>
                ))}
              </ol>
            </section>
          </div>
          <section aria-labelledby="fin-networth-title">
            <h2 id="fin-networth-title">淨資產</h2>
            <NetWorthChart report={report} />
          </section>
        </>
      )}
    </div>
  );
}

type Holding = {
  accountId: string;
  symbol: string;
  name: string;
  currency: string;
  quantity: string;
  cost: number;
  average: string;
  price: string | null;
  priceDate: string;
  priceSource: string;
  value: number;
  unrealized: number;
  realized: number;
  dividends: number;
};
type Trade = {
  id: string;
  accountId: string;
  symbol: string;
  name: string;
  date: string;
  kind: 'buy' | 'sell' | 'dividend' | 'split';
  quantity: string;
  price: string;
  amount: number;
  fee: number;
  memo: string;
};
const TRADE_LABELS: Record<Trade['kind'], string> = {
  buy: '買入',
  sell: '賣出',
  dividend: '股利',
  split: '拆股',
};
const percent = (part: number, whole: number) =>
  whole ? `${part >= 0 ? '+' : ''}${((part / whole) * 100).toFixed(1)}%` : '';

/** Holdings with cost and gains, trades, and prices for investment accounts. */
function InvestmentsTab({ overview, call, version, onSaved, onError }: Shared) {
  const brokers = overview.accounts.filter(
    (item) => item.type === 'investment' && !item.archived
  );
  const [accountId, setAccountId] = useState('');
  const [data, setData] = useState<{ holdings: Holding[]; trades: Trade[] }>();
  const [local, setLocal] = useState(0);
  const [form, setForm] = useState({
    kind: 'buy' as Trade['kind'],
    accountId: brokers[0]?.id ?? '',
    symbol: '',
    name: '',
    date: dayText(new Date()),
    quantity: '',
    price: '',
    fee: '',
    amount: '',
  });
  // biome-ignore lint/correctness/useExhaustiveDependencies: version and local mean reload
  useEffect(() => {
    let live = true;
    call<{ holdings: Holding[]; trades: Trade[] }>(
      '/investments',
      undefined,
      accountId ? { accountId } : {}
    )
      .then((next) => live && setData(next))
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, accountId, version, local]);
  const act = async (
    route: string,
    payload: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call(route, payload);
      setLocal((n) => n + 1);
      onSaved(text);
      return true;
    } catch (reason) {
      onError(message(reason));
      return false;
    }
  };
  if (!brokers.length)
    return (
      <p className="fin-empty">
        還沒有投資帳戶。在「帳戶」新增類型為「投資」的帳戶（例如證券戶），就能記錄買賣、股利與持股。
      </p>
    );
  const name = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  const held =
    data?.holdings.filter(
      (item) => Number(item.quantity) > 0 || item.realized || item.dividends
    ) ?? [];
  const byCurrency = held.reduce<
    Record<
      string,
      { value: number; cost: number; realized: number; dividends: number }
    >
  >((sum, item) => {
    sum[item.currency] ??= { value: 0, cost: 0, realized: 0, dividends: 0 };
    const row = sum[item.currency];
    row.value += item.value;
    row.cost += item.cost;
    row.realized += item.realized;
    row.dividends += item.dividends;
    return sum;
  }, {});
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const ok = await act(
      '/trades',
      {
        id: uniqueId(),
        ...form,
        symbol: form.symbol.trim().toUpperCase(),
        fee: form.fee.trim() || undefined,
        amount: form.amount.trim() || undefined,
      },
      `已記錄${TRADE_LABELS[form.kind]} ${form.symbol.trim().toUpperCase()}`
    );
    if (ok) setForm({ ...form, quantity: '', price: '', fee: '', amount: '' });
  };
  return (
    <div className="fin-investments">
      <div className="fin-filters">
        <select
          aria-label="投資帳戶"
          value={accountId}
          onChange={(event) => setAccountId(event.target.value)}
        >
          <option value="">全部投資帳戶</option>
          {brokers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={async () => {
            try {
              await call('/prices/sync', {});
              setLocal((n) => n + 1);
              onSaved('已更新台股行情（TWSE 盤後）');
            } catch (reason) {
              onError(message(reason));
            }
          }}
        >
          更新台股行情
        </button>
      </div>
      {Object.entries(byCurrency).map(([currency, sum]) => (
        <div
          key={currency}
          className="fin-metric-group"
          role="group"
          aria-label={`投資合計 ${currency}`}
        >
          <div>
            <span>市值</span>
            <strong>{money(sum.value, currency)}</strong>
            <small>成本 {money(sum.cost, currency)}</small>
          </div>
          <div>
            <span>未實現損益</span>
            <strong className={sum.value - sum.cost < 0 ? 'fin-out' : 'fin-in'}>
              {money(sum.value - sum.cost, currency)}
            </strong>
            <small>{percent(sum.value - sum.cost, sum.cost)}</small>
          </div>
          <div>
            <span>已實現＋股利</span>
            <strong>{money(sum.realized + sum.dividends, currency)}</strong>
            <small>
              已實現 {money(sum.realized, currency)} · 股利{' '}
              {money(sum.dividends, currency)}
            </small>
          </div>
        </div>
      ))}
      <form className="fin-quick" aria-label="記錄投資" onSubmit={submit}>
        <select
          aria-label="投資類型"
          value={form.kind}
          onChange={(event) =>
            setForm({ ...form, kind: event.target.value as Trade['kind'] })
          }
        >
          {Object.entries(TRADE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="交易帳戶"
          value={form.accountId}
          onChange={(event) =>
            setForm({ ...form, accountId: event.target.value })
          }
        >
          {brokers.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <input
          aria-label="代號"
          placeholder="代號（2330、AAPL）"
          value={form.symbol}
          onChange={(event) => setForm({ ...form, symbol: event.target.value })}
        />
        <input
          aria-label="名稱"
          placeholder="名稱（選填）"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <input
          aria-label="投資日期"
          type="date"
          value={form.date}
          onChange={(event) => setForm({ ...form, date: event.target.value })}
        />
        {form.kind === 'dividend' ? (
          <input
            aria-label="股利金額"
            inputMode="decimal"
            placeholder="股利金額"
            value={form.amount}
            onChange={(event) =>
              setForm({ ...form, amount: event.target.value })
            }
          />
        ) : (
          <input
            aria-label={form.kind === 'split' ? '拆股比例' : '數量'}
            inputMode="decimal"
            placeholder={form.kind === 'split' ? '比例（1 拆 2 填 2）' : '股數'}
            value={form.quantity}
            onChange={(event) =>
              setForm({ ...form, quantity: event.target.value })
            }
          />
        )}
        {(form.kind === 'buy' || form.kind === 'sell') && (
          <>
            <input
              aria-label="成交價"
              inputMode="decimal"
              placeholder="成交價"
              value={form.price}
              onChange={(event) =>
                setForm({ ...form, price: event.target.value })
              }
            />
            <input
              aria-label="手續費"
              inputMode="decimal"
              placeholder="手續費＋稅"
              value={form.fee}
              onChange={(event) =>
                setForm({ ...form, fee: event.target.value })
              }
            />
          </>
        )}
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 記錄
        </button>
      </form>
      {held.length ? (
        <div className="fin-table-scroll">
          <table className="fin-table" aria-label="持股">
            <thead>
              <tr>
                <th scope="col">代號</th>
                <th scope="col">帳戶</th>
                <th scope="col" className="fin-num">
                  數量
                </th>
                <th scope="col" className="fin-num">
                  平均成本
                </th>
                <th scope="col" className="fin-num">
                  現價
                </th>
                <th scope="col" className="fin-num">
                  市值
                </th>
                <th scope="col" className="fin-num">
                  未實現
                </th>
                <th scope="col" className="fin-num">
                  已實現＋股利
                </th>
                <th scope="col">
                  <span className="fin-visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {held.map((item) => (
                <tr
                  key={`${item.accountId}-${item.symbol}`}
                  aria-label={`持股 ${item.symbol}`}
                >
                  <td>
                    <strong>{item.symbol}</strong>
                    {item.name && <small>{item.name}</small>}
                  </td>
                  <td>{name(item.accountId)}</td>
                  <td className="fin-num">{item.quantity}</td>
                  <td className="fin-num">{item.average}</td>
                  <td className="fin-num">
                    {item.price ?? '—'}
                    <small>
                      {item.priceDate} {item.priceSource}
                    </small>
                  </td>
                  <td className="fin-num">
                    {money(item.value, item.currency)}
                  </td>
                  <td
                    className={`fin-num ${item.unrealized < 0 ? 'fin-out' : 'fin-in'}`}
                  >
                    {money(item.unrealized, item.currency)}
                    <small>{percent(item.unrealized, item.cost)}</small>
                  </td>
                  <td className="fin-num">
                    {money(item.realized + item.dividends, item.currency)}
                  </td>
                  <td>
                    <button
                      type="button"
                      aria-label={`更新價格 ${item.symbol}`}
                      onClick={() => {
                        const value = window.prompt(
                          `${item.symbol} 今天的價格`,
                          item.price ?? ''
                        );
                        if (value)
                          void act(
                            '/prices',
                            { symbol: item.symbol, price: value.trim() },
                            `已更新 ${item.symbol} 價格`
                          );
                      }}
                    >
                      價格
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="fin-muted">還沒有持股。</p>
      )}
      <h2>投資紀錄</h2>
      {data?.trades.length ? (
        <ul className="fin-account-rows">
          {data.trades.map((row) => (
            <li key={row.id}>
              <span className="fin-account-main">
                <span>
                  <strong>
                    {TRADE_LABELS[row.kind]} {row.symbol} {row.name}
                  </strong>
                  <small>
                    {row.date} · {name(row.accountId)}
                    {row.kind === 'buy' || row.kind === 'sell'
                      ? ` · ${row.quantity} @ ${row.price}${row.fee ? ` · 費用 ${amountText(row.fee, overview.accounts.find((a) => a.id === row.accountId)?.currency ?? 'TWD')}` : ''}`
                      : row.kind === 'split'
                        ? ` · 1 拆 ${row.quantity}`
                        : ''}
                  </small>
                </span>
                {row.amount > 0 && (
                  <span>
                    {money(
                      row.amount,
                      overview.accounts.find((a) => a.id === row.accountId)
                        ?.currency ?? 'TWD'
                    )}
                  </span>
                )}
              </span>
              <button
                type="button"
                className="fin-danger"
                aria-label={`刪除投資紀錄 ${row.symbol} ${row.date}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `刪除這筆${TRADE_LABELS[row.kind]}？對應的現金交易也會一起刪除。`
                    )
                  )
                    void act(
                      '/trades/delete',
                      { id: row.id },
                      '已刪除投資紀錄'
                    );
                }}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="fin-muted">還沒有投資紀錄。</p>
      )}
    </div>
  );
}
