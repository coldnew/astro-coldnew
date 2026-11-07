import {
  ArrowLeftRight,
  Check,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  type FormEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  type BudgetLine,
  type BudgetReport,
  FinanceBudget,
} from '../FinanceBudget';
import { uniqueId } from './browser-utils';
import {
  ACCOUNT_TYPES,
  accountTypeLabel,
  amountText,
  type Category,
  categoryTree,
  cleanAmount,
  dayText,
  type Entry,
  entryCategory,
  type GroupBy,
  groupEntries,
  isLiability,
  money,
  nextStatus,
  PERIODS,
  type Period,
  periodRange,
  STATUS_LABELS,
  signedAmount,
  totals,
} from './finance-app-model';

export type FinanceTab =
  | 'overview'
  | 'transactions'
  | 'budgets'
  | 'accounts'
  | 'categories';
const TABS: [FinanceTab, string][] = [
  ['overview', '總覽'],
  ['transactions', '交易'],
  ['budgets', '預算'],
  ['accounts', '帳戶'],
  ['categories', '分類'],
];
export const FINANCE_TABS: FinanceTab[] = TABS.map(([key]) => key);

type Account = {
  id: string;
  name: string;
  currency: string;
  opening: number;
  type: string;
  archived: number;
  sort: number;
  balance: number;
  uncleared: number;
};
type Payee = {
  payee: string;
  kind: Entry['kind'];
  category: string;
  accountId: string;
};
type Overview = {
  accounts: Account[];
  categories: Category[];
  payees: Payee[];
  tags: string[];
};

/** Finance API calls for one workspace; errors carry the server message. */
function useFinance(workspace: string) {
  return useCallback(
    async <T,>(
      route: string,
      payload?: Record<string, unknown>,
      params: Record<string, string> = {}
    ): Promise<T> => {
      const query = new URLSearchParams({ workspace, ...params });
      const response = await fetch(
        `/api/workspace/finance${route}${payload ? '' : `?${query}`}`,
        {
          method: payload ? 'POST' : 'GET',
          headers: payload ? { 'Content-Type': 'application/json' } : undefined,
          body: payload ? JSON.stringify({ ...payload, workspace }) : undefined,
          cache: 'no-store',
        }
      );
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '理財資料暫時無法使用');
      return data as T;
    },
    [workspace]
  );
}
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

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
  const shared = { overview, call, onSaved: saved, onError: setError, version };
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
      {tab === 'categories' && <CategoriesTab {...shared} />}
    </section>
  );
}

type Shared = {
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onSaved: (status: string) => void;
  onError: (error: string) => void;
  version: number;
};

/** One line to record income, an expense or a transfer, keyboard first. */
function QuickEntry({
  overview,
  call,
  onSaved,
  onError,
  focus = 0,
}: Shared & { focus?: number }) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [kind, setKind] = useState<Entry['kind']>('expense');
  const [amount, setAmount] = useState('');
  const [payee, setPayee] = useState('');
  const [category, setCategory] = useState('');
  const [accountId, setAccountId] = useState(open[0]?.id ?? '');
  const [toAccountId, setToAccountId] = useState('');
  const [date, setDate] = useState(dayText(new Date()));
  const [tags, setTags] = useState('');
  const [memo, setMemo] = useState('');
  const [busy, setBusy] = useState(false);
  const touched = useRef(false);
  const amountRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (focus) amountRef.current?.focus();
  }, [focus]);
  useEffect(() => {
    if (!open.some((item) => item.id === accountId))
      setAccountId(open[0]?.id ?? '');
  }, [open, accountId]);
  const account = open.find((item) => item.id === accountId);
  const currency = account?.currency ?? 'TWD';
  const paths = overview.categories
    .filter((item) => item.kind === kind && !item.archived)
    .map((item) => item.path);
  // A known payee brings back what it was recorded with last time.
  const pickPayee = (value: string) => {
    setPayee(value);
    const known = overview.payees.find((item) => item.payee === value);
    if (!known || touched.current) return;
    if (known.kind !== 'transfer') {
      setKind(known.kind);
      setCategory(known.category);
    }
    if (open.some((item) => item.id === known.accountId))
      setAccountId(known.accountId);
  };
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const value = cleanAmount(amount, currency);
    if (!account) return onError('請先在「帳戶」建立帳戶');
    if (!value || Number(value) <= 0) return onError('請輸入大於零的金額');
    if (kind === 'transfer' && !toAccountId) return onError('請選擇轉入帳戶');
    setBusy(true);
    try {
      await call('/transactions', {
        id: uniqueId(),
        kind,
        amount: value,
        payee,
        category: kind === 'transfer' ? '' : category,
        accountId,
        toAccountId: kind === 'transfer' ? toAccountId : undefined,
        date,
        tags,
        memo,
      });
      onSaved(
        `已記一筆：${payee || (kind === 'transfer' ? '轉帳' : category || '未分類')} ${money(Math.round(Number(value) * 10 ** (currency === 'JPY' ? 0 : 2)), currency)}`
      );
      setAmount('');
      setPayee('');
      setMemo('');
      setTags('');
      touched.current = false;
      amountRef.current?.focus();
    } catch (reason) {
      onError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="fin-quick" aria-label="記一筆" onSubmit={submit}>
      <div className="fin-kinds" role="radiogroup" aria-label="類型">
        {(
          [
            ['expense', '支出'],
            ['income', '收入'],
            ['transfer', '轉帳'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={kind === key}
            onClick={() => setKind(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <input
        ref={amountRef}
        aria-label="金額"
        inputMode="decimal"
        placeholder={`金額（${currency}）`}
        value={amount}
        onChange={(event) => setAmount(event.target.value)}
      />
      <input
        aria-label="對象"
        placeholder="對象（店家、人）"
        list="fin-payees"
        value={payee}
        onChange={(event) => pickPayee(event.target.value)}
      />
      {kind !== 'transfer' && (
        <input
          aria-label="分類"
          placeholder="分類"
          list={`fin-categories-${kind}`}
          value={category}
          onChange={(event) => {
            touched.current = true;
            setCategory(event.target.value);
          }}
        />
      )}
      <select
        aria-label={kind === 'transfer' ? '轉出帳戶' : '帳戶'}
        value={accountId}
        onChange={(event) => {
          touched.current = true;
          setAccountId(event.target.value);
        }}
      >
        {open.map((item) => (
          <option key={item.id} value={item.id}>
            {item.name}
          </option>
        ))}
      </select>
      {kind === 'transfer' && (
        <select
          aria-label="轉入帳戶"
          value={toAccountId}
          onChange={(event) => setToAccountId(event.target.value)}
        >
          <option value="">轉入帳戶…</option>
          {open
            .filter(
              (item) => item.id !== accountId && item.currency === currency
            )
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
        </select>
      )}
      <input
        aria-label="日期"
        type="date"
        value={date}
        onChange={(event) => setDate(event.target.value)}
      />
      <input
        aria-label="標籤"
        placeholder="標籤（逗號分隔）"
        list="fin-tags"
        value={tags}
        onChange={(event) => setTags(event.target.value)}
      />
      <input
        aria-label="備註"
        placeholder="備註"
        value={memo}
        onChange={(event) => setMemo(event.target.value)}
      />
      <button type="submit" className="fin-primary" disabled={busy}>
        <Plus size={15} aria-hidden="true" /> 記一筆
      </button>
      <datalist id="fin-payees">
        {overview.payees.map((item) => (
          <option key={item.payee} value={item.payee} />
        ))}
      </datalist>
      {(['income', 'expense'] as const).map((key) => (
        <datalist key={key} id={`fin-categories-${key}`}>
          {overview.categories
            .filter((item) => item.kind === key && !item.archived)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
      ))}
      <datalist id="fin-tags">
        {overview.tags.map((tag) => (
          <option key={tag} value={tag} />
        ))}
      </datalist>
      {kind !== 'transfer' && paths.length === 0 && (
        <small className="fin-muted">
          輸入新的分類名稱即可，之後可在「分類」整理。
        </small>
      )}
    </form>
  );
}

function OverviewTab(
  props: Shared & {
    focusEntry: number;
    onShowAccount: (id: string) => void;
    onOpenPage: (path: string) => void;
  }
) {
  const { overview, call, version, onShowAccount } = props;
  const [month, setMonth] = useState<Entry[]>([]);
  const [recent, setRecent] = useState<Entry[]>([]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    const range = periodRange('month');
    call<{ entries: Entry[] }>('/transactions', undefined, {
      from: range.from,
      to: range.to,
      limit: '5000',
    })
      .then((data) => setMonth(data.entries))
      .catch(() => {});
    call<{ entries: Entry[] }>('/transactions', undefined, { limit: '8' })
      .then((data) => setRecent(data.entries))
      .catch(() => {});
  }, [call, version]);
  const open = overview.accounts.filter((item) => !item.archived);
  const currencies = [...new Set(open.map((item) => item.currency))];
  const flows = totals(month);
  const name = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '';
  return (
    <div className="fin-overview">
      <QuickEntry {...props} focus={props.focusEntry} />
      {open.length === 0 && (
        <p className="fin-empty">
          還沒有帳戶。先到「帳戶」建立現金、銀行或信用卡帳戶，就能開始記帳。
        </p>
      )}
      <div className="fin-metrics" role="group" aria-label="總覽">
        {currencies.map((currency) => {
          const own = open.filter((item) => item.currency === currency);
          const assets = own
            .filter((item) => !isLiability(item.type))
            .reduce((sum, item) => sum + item.balance, 0);
          const debts = own
            .filter((item) => isLiability(item.type))
            .reduce((sum, item) => sum + item.balance, 0);
          const flow = flows[currency] ?? { income: 0, expense: 0 };
          return (
            <div key={currency} className="fin-metric-group">
              <div>
                <span>淨資產（{currency}）</span>
                <strong>{money(assets + debts, currency)}</strong>
                <small>
                  資產 {money(assets, currency)} · 負債 {money(debts, currency)}
                </small>
              </div>
              <div>
                <span>本月收入</span>
                <strong className="fin-in">
                  {money(flow.income, currency)}
                </strong>
              </div>
              <div>
                <span>本月支出</span>
                <strong className="fin-out">
                  {money(flow.expense, currency)}
                </strong>
                <small>
                  結餘 {money(flow.income - flow.expense, currency)}
                </small>
              </div>
            </div>
          );
        })}
      </div>
      <div className="fin-columns">
        <section aria-labelledby="fin-accounts-title">
          <h2 id="fin-accounts-title">帳戶</h2>
          <ul className="fin-account-list">
            {open.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onShowAccount(item.id)}>
                  <span>
                    <strong>{item.name}</strong>
                    <small>{accountTypeLabel(item.type)}</small>
                  </span>
                  <span className={item.balance < 0 ? 'fin-out' : ''}>
                    {money(item.balance, item.currency)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="fin-recent-title">
          <h2 id="fin-recent-title">最近的交易</h2>
          {recent.length ? (
            <ul className="fin-recent">
              {recent.map((entry) => (
                <li key={entry.id}>
                  <span>
                    <strong>{entry.payee || entryCategory(entry)}</strong>
                    <small>
                      {entry.date} · {entryCategory(entry)} ·{' '}
                      {name(entry.accountId)}
                    </small>
                  </span>
                  <span
                    className={signedAmount(entry) < 0 ? 'fin-out' : 'fin-in'}
                  >
                    {entry.kind === 'transfer'
                      ? money(entry.amount, entry.currency)
                      : money(signedAmount(entry), entry.currency)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="fin-muted">還沒有交易。</p>
          )}
        </section>
      </div>
    </div>
  );
}

function TransactionsTab(
  props: Shared & {
    accountFilter: string;
    onAccountFilter: (id: string) => void;
    onOpenPage: (path: string) => void;
  }
) {
  const { overview, call, version, onSaved, onError, accountFilter } = props;
  const [period, setPeriod] = useState<Period>('month');
  const [custom, setCustom] = useState({ from: '', to: '' });
  const [category, setCategory] = useState('');
  const [kind, setKind] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [tag, setTag] = useState('');
  const [search, setSearch] = useState('');
  const [deleted, setDeleted] = useState(false);
  const [groupBy, setGroupBy] = useState<GroupBy>('date');
  const [entries, setEntries] = useState<Entry[]>([]);
  const [more, setMore] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [editing, setEditing] = useState<Entry | null>(null);
  const [bulkCategory, setBulkCategory] = useState('');
  const range = period === 'custom' ? custom : periodRange(period);
  const params = useMemo(() => {
    const value: Record<string, string> = { limit: '2000' };
    if (range.from) value.from = range.from;
    if (range.to) value.to = range.to;
    if (accountFilter) value.accountId = accountFilter;
    if (category) value.category = category;
    if (kind) value.kind = kind;
    if (statusFilter) value.status = statusFilter;
    if (tag) value.tag = tag;
    if (search.trim()) value.text = search.trim();
    if (deleted) value.deleted = '1';
    return value;
  }, [
    range.from,
    range.to,
    accountFilter,
    category,
    kind,
    statusFilter,
    tag,
    search,
    deleted,
  ]);
  const key = JSON.stringify(params);
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: params by content
  useEffect(() => {
    let live = true;
    call<{ entries: Entry[]; more: boolean }>(
      '/transactions',
      undefined,
      params
    )
      .then((data) => {
        if (!live) return;
        setEntries(data.entries);
        setMore(data.more);
        setSelected(new Set());
      })
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, key, version, local]);
  const refresh = (text: string) => {
    setLocal((n) => n + 1);
    onSaved(text);
  };
  const accountName = (id: string) =>
    overview.accounts.find((item) => item.id === id)?.name ?? '（已刪除）';
  const groups = groupEntries(entries, groupBy, accountName);
  const flows = totals(entries);
  const toggleStatus = async (entry: Entry) => {
    if (entry.status === 'reconciled') return;
    try {
      await call('/transactions/status', {
        ids: [entry.id],
        status: nextStatus(entry.status),
      });
      refresh(`已標為${STATUS_LABELS[nextStatus(entry.status)]}`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const bulk = async (action: 'cleared' | 'delete' | 'category') => {
    const chosen = entries.filter((entry) => selected.has(entry.id));
    try {
      if (action === 'cleared')
        await call('/transactions/status', {
          ids: chosen.map((entry) => entry.id),
          status: 'cleared',
        });
      else if (action === 'delete') {
        if (
          !window.confirm(
            `刪除選取的 ${chosen.length} 筆交易？之後可勾選「包含已刪除」還原。`
          )
        )
          return;
        for (const entry of chosen)
          await call('/transaction-state', {
            id: entry.id,
            revision: entry.revision,
            deleted: true,
          });
      } else {
        if (!bulkCategory.trim()) return onError('請輸入分類');
        for (const entry of chosen.filter((item) => item.kind !== 'transfer'))
          await call('/transactions/update', {
            id: entry.id,
            revision: entry.revision,
            category: bulkCategory.trim(),
          });
      }
      refresh(
        action === 'delete'
          ? `已刪除 ${chosen.length} 筆`
          : action === 'cleared'
            ? `已將 ${chosen.length} 筆標為已結清`
            : `已將 ${chosen.length} 筆改為「${bulkCategory.trim()}」`
      );
    } catch (reason) {
      onError(message(reason));
      setLocal((n) => n + 1);
    }
  };
  const allPaths = overview.categories.map((item) => item.path);
  return (
    <div className="fin-transactions">
      <QuickEntry {...props} />
      <div className="fin-filters" role="search" aria-label="篩選交易">
        <select
          aria-label="期間"
          value={period}
          onChange={(event) => setPeriod(event.target.value as Period)}
        >
          {PERIODS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {period === 'custom' && (
          <>
            <input
              type="date"
              aria-label="開始日期"
              value={custom.from}
              onChange={(event) =>
                setCustom({ ...custom, from: event.target.value })
              }
            />
            <input
              type="date"
              aria-label="結束日期"
              value={custom.to}
              onChange={(event) =>
                setCustom({ ...custom, to: event.target.value })
              }
            />
          </>
        )}
        <select
          aria-label="帳戶篩選"
          value={accountFilter}
          onChange={(event) => props.onAccountFilter(event.target.value)}
        >
          <option value="">全部帳戶</option>
          {overview.accounts.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name}
            </option>
          ))}
        </select>
        <select
          aria-label="分類篩選"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value="">全部分類</option>
          {allPaths.map((path) => (
            <option key={path} value={path}>
              {path}
            </option>
          ))}
        </select>
        <select
          aria-label="類型篩選"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">全部類型</option>
          <option value="expense">支出</option>
          <option value="income">收入</option>
          <option value="transfer">轉帳</option>
        </select>
        <select
          aria-label="狀態篩選"
          value={statusFilter}
          onChange={(event) => setStatusFilter(event.target.value)}
        >
          <option value="">全部狀態</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {overview.tags.length > 0 && (
          <select
            aria-label="標籤篩選"
            value={tag}
            onChange={(event) => setTag(event.target.value)}
          >
            <option value="">全部標籤</option>
            {overview.tags.map((item) => (
              <option key={item} value={item}>
                #{item}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          aria-label="搜尋交易"
          placeholder="搜尋對象、備註、分類…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        <select
          aria-label="分組"
          value={groupBy}
          onChange={(event) => setGroupBy(event.target.value as GroupBy)}
        >
          <option value="none">不分組</option>
          <option value="date">依日期</option>
          <option value="month">依月份</option>
          <option value="category">依分類</option>
          <option value="account">依帳戶</option>
        </select>
        <label className="fin-check">
          <input
            type="checkbox"
            checked={deleted}
            onChange={(event) => setDeleted(event.target.checked)}
          />
          包含已刪除
        </label>
      </div>
      <p className="fin-summary" aria-live="polite">
        {entries.length} 筆{more ? '（只顯示最近 2000 筆，請縮小範圍）' : ''}
        {Object.entries(flows).map(([currency, flow]) => (
          <span key={currency}>
            {' · '}收入 {money(flow.income, currency)} · 支出{' '}
            {money(flow.expense, currency)}
          </span>
        ))}
      </p>
      {selected.size > 0 && (
        <div className="fin-bulk" role="toolbar" aria-label="選取的交易">
          <span>已選取 {selected.size} 筆</span>
          <input
            aria-label="批次分類"
            placeholder="改為分類…"
            list="fin-all-categories"
            value={bulkCategory}
            onChange={(event) => setBulkCategory(event.target.value)}
          />
          <button type="button" onClick={() => void bulk('category')}>
            套用分類
          </button>
          <button type="button" onClick={() => void bulk('cleared')}>
            <Check size={14} aria-hidden="true" /> 標為已結清
          </button>
          <button
            type="button"
            className="fin-danger"
            onClick={() => void bulk('delete')}
          >
            <Trash2 size={14} aria-hidden="true" /> 刪除
          </button>
          <datalist id="fin-all-categories">
            {allPaths.map((path) => (
              <option key={path} value={path} />
            ))}
          </datalist>
        </div>
      )}
      {entries.length === 0 ? (
        <p className="fin-empty">這個範圍沒有交易。</p>
      ) : (
        <div className="fin-table-scroll">
          <table className="fin-table">
            <thead>
              <tr>
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="全選"
                    checked={selected.size === entries.length}
                    onChange={(event) =>
                      setSelected(
                        event.target.checked
                          ? new Set(entries.map((entry) => entry.id))
                          : new Set()
                      )
                    }
                  />
                </th>
                <th scope="col">日期</th>
                <th scope="col">對象／備註</th>
                <th scope="col">分類</th>
                <th scope="col">帳戶</th>
                <th scope="col" className="fin-num">
                  金額
                </th>
                {accountFilter && (
                  <th scope="col" className="fin-num">
                    餘額
                  </th>
                )}
                <th scope="col">狀態</th>
                <th scope="col">
                  <span className="fin-visually-hidden">操作</span>
                </th>
              </tr>
            </thead>
            {groups.map((group) => (
              <tbody key={group.key || 'all'}>
                {group.label && (
                  <tr className="fin-group">
                    <th colSpan={accountFilter ? 9 : 8} scope="rowgroup">
                      {group.label}
                      <small>
                        {Object.entries(totals(group.entries))
                          .map(
                            ([currency, flow]) =>
                              `${money(flow.income - flow.expense, currency)}`
                          )
                          .join(' · ')}
                      </small>
                    </th>
                  </tr>
                )}
                {group.entries.map((entry) => {
                  const amount = signedAmount(
                    entry,
                    accountFilter || undefined
                  );
                  return (
                    <tr
                      key={entry.id}
                      className={entry.deleted ? 'fin-deleted' : undefined}
                      aria-label={`${entry.date} ${entry.payee || entryCategory(entry)}`}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`選取 ${entry.payee || entryCategory(entry)}`}
                          checked={selected.has(entry.id)}
                          onChange={(event) => {
                            const next = new Set(selected);
                            if (event.target.checked) next.add(entry.id);
                            else next.delete(entry.id);
                            setSelected(next);
                          }}
                        />
                      </td>
                      <td>{entry.date}</td>
                      <td>
                        <strong>{entry.payee || '—'}</strong>
                        {entry.memo && <small>{entry.memo}</small>}
                        {entry.tags && (
                          <small className="fin-tags">
                            {entry.tags
                              .split(',')
                              .map((item) => `#${item}`)
                              .join(' ')}
                          </small>
                        )}
                        {entry.pagePath && (
                          <button
                            type="button"
                            className="fin-link"
                            onClick={() =>
                              props.onOpenPage(entry.pagePath as string)
                            }
                          >
                            {entry.pageTitle || '相關筆記'}
                          </button>
                        )}
                      </td>
                      <td>
                        {entry.kind === 'transfer' && (
                          <ArrowLeftRight size={13} aria-hidden="true" />
                        )}{' '}
                        {entryCategory(entry)}
                      </td>
                      <td>
                        {accountName(entry.accountId)}
                        {entry.toAccountId &&
                          ` → ${accountName(entry.toAccountId)}`}
                      </td>
                      <td
                        className={`fin-num ${amount < 0 ? 'fin-out' : amount > 0 ? 'fin-in' : ''}`}
                      >
                        {money(
                          entry.kind === 'transfer' && !accountFilter
                            ? entry.amount
                            : amount,
                          entry.currency
                        )}
                      </td>
                      {accountFilter && (
                        <td className="fin-num">
                          {entry.balance == null
                            ? ''
                            : money(entry.balance, entry.currency)}
                        </td>
                      )}
                      <td>
                        <button
                          type="button"
                          className={`fin-status-chip ${entry.status}`}
                          aria-label={`狀態：${STATUS_LABELS[entry.status]}`}
                          title={
                            entry.status === 'reconciled'
                              ? '已核對（對帳後鎖定）'
                              : '點擊切換已結清'
                          }
                          disabled={
                            Boolean(entry.deleted) ||
                            entry.status === 'reconciled'
                          }
                          onClick={() => void toggleStatus(entry)}
                        >
                          {STATUS_LABELS[entry.status]}
                        </button>
                      </td>
                      <td>
                        {entry.deleted ? (
                          <button
                            type="button"
                            aria-label={`還原 ${entry.payee || entryCategory(entry)}`}
                            onClick={async () => {
                              try {
                                await call('/transaction-state', {
                                  id: entry.id,
                                  revision: entry.revision,
                                  deleted: false,
                                });
                                refresh('已還原');
                              } catch (reason) {
                                onError(message(reason));
                              }
                            }}
                          >
                            <RotateCcw size={14} aria-hidden="true" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            aria-label={`編輯 ${entry.payee || entryCategory(entry)}`}
                            onClick={() => setEditing(entry)}
                          >
                            <Pencil size={14} aria-hidden="true" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            ))}
          </table>
        </div>
      )}
      {editing && (
        <TransactionEditor
          entry={editing}
          overview={overview}
          call={call}
          onClose={() => setEditing(null)}
          onSaved={(text) => {
            setEditing(null);
            refresh(text);
          }}
          onError={onError}
        />
      )}
    </div>
  );
}

/** Every field of one transaction, including splits, deletion and status. */
function TransactionEditor({
  entry,
  overview,
  call,
  onClose,
  onSaved,
  onError,
}: {
  entry: Entry;
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onClose: () => void;
  onSaved: (status: string) => void;
  onError: (error: string) => void;
}) {
  const [form, setForm] = useState({
    kind: entry.kind,
    date: entry.date,
    payee: entry.payee,
    category: entry.category,
    memo: entry.memo,
    tags: entry.tags,
    status: entry.status,
    accountId: entry.accountId,
    toAccountId: entry.toAccountId ?? '',
    amount: amountText(entry.amount, entry.currency),
  });
  const [splits, setSplits] = useState(
    entry.splits.map((split) => ({
      category: split.category,
      amount: amountText(split.amount, entry.currency),
      memo: split.memo,
    }))
  );
  const [busy, setBusy] = useState(false);
  const account = overview.accounts.find((item) => item.id === form.accountId);
  const currency = account?.currency ?? entry.currency;
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const splitTotal = splits.reduce(
    (sum, split) => sum + Number(cleanAmount(split.amount, currency) || 0),
    0
  );
  const save = async (event: FormEvent) => {
    event.preventDefault();
    const amount = cleanAmount(form.amount, currency);
    if (!amount) return onError('金額格式不正確');
    setBusy(true);
    try {
      await call('/transactions/update', {
        id: entry.id,
        revision: entry.revision,
        ...form,
        amount,
        toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
        category:
          form.kind === 'transfer' || splits.length ? '' : form.category,
        splits:
          form.kind === 'transfer'
            ? []
            : splits.map((split) => ({
                ...split,
                amount: cleanAmount(split.amount, currency),
              })),
      });
      onSaved('已儲存交易');
    } catch (reason) {
      onError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const remove = async () => {
    try {
      await call('/transaction-state', {
        id: entry.id,
        revision: entry.revision,
        deleted: true,
      });
      onSaved('已刪除交易，可勾選「包含已刪除」還原');
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <div className="fin-dialog-backdrop">
      <form
        className="fin-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="編輯交易"
        onSubmit={save}
        onKeyDown={(event) => {
          if (event.key === 'Escape') onClose();
        }}
      >
        <header>
          <h2>編輯交易</h2>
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
            日期
            <input
              type="date"
              value={form.date}
              onChange={(event) => set({ date: event.target.value })}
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
          <label>
            {form.kind === 'transfer' ? '轉出帳戶' : '帳戶'}
            <select
              value={form.accountId}
              onChange={(event) => set({ accountId: event.target.value })}
            >
              {overview.accounts.map((item) => (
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
                {overview.accounts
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
            對象
            <input
              list="fin-payees-edit"
              value={form.payee}
              onChange={(event) => set({ payee: event.target.value })}
            />
          </label>
          {form.kind !== 'transfer' && !splits.length && (
            <label>
              分類
              <input
                list="fin-categories-edit"
                value={form.category}
                onChange={(event) => set({ category: event.target.value })}
              />
            </label>
          )}
          <label>
            狀態
            <select
              value={form.status}
              onChange={(event) => set({ status: event.target.value })}
            >
              {Object.entries(STATUS_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            標籤
            <input
              value={form.tags}
              onChange={(event) => set({ tags: event.target.value })}
            />
          </label>
          <label className="fin-wide">
            備註
            <input
              value={form.memo}
              onChange={(event) => set({ memo: event.target.value })}
            />
          </label>
        </div>
        {form.kind !== 'transfer' && (
          <fieldset className="fin-splits">
            <legend>分割到多個分類</legend>
            {splits.map((split, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: lines are edited in place
              <div key={index} className="fin-split">
                <input
                  aria-label={`分割 ${index + 1} 分類`}
                  list="fin-categories-edit"
                  value={split.category}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, category: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <input
                  aria-label={`分割 ${index + 1} 金額`}
                  inputMode="decimal"
                  value={split.amount}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, amount: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <input
                  aria-label={`分割 ${index + 1} 備註`}
                  placeholder="備註"
                  value={split.memo}
                  onChange={(event) =>
                    setSplits(
                      splits.map((item, i) =>
                        i === index
                          ? { ...item, memo: event.target.value }
                          : item
                      )
                    )
                  }
                />
                <button
                  type="button"
                  aria-label={`移除分割 ${index + 1}`}
                  onClick={() =>
                    setSplits(splits.filter((_, i) => i !== index))
                  }
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            ))}
            <div className="fin-split-actions">
              <button
                type="button"
                onClick={() =>
                  setSplits(
                    splits.length
                      ? [...splits, { category: '', amount: '', memo: '' }]
                      : [
                          {
                            category: form.category,
                            amount: form.amount,
                            memo: '',
                          },
                          { category: '', amount: '', memo: '' },
                        ]
                  )
                }
              >
                <Plus size={14} aria-hidden="true" />{' '}
                {splits.length ? '新增一行' : '分割'}
              </button>
              {splits.length > 0 && (
                <small
                  className={
                    Math.abs(
                      splitTotal -
                        Number(cleanAmount(form.amount, currency) || 0)
                    ) > 1e-9
                      ? 'fin-out'
                      : 'fin-muted'
                  }
                >
                  合計 {splitTotal.toFixed(currency === 'JPY' ? 0 : 2)} ／{' '}
                  {form.amount}
                </small>
              )}
            </div>
          </fieldset>
        )}
        <datalist id="fin-payees-edit">
          {overview.payees.map((item) => (
            <option key={item.payee} value={item.payee} />
          ))}
        </datalist>
        <datalist id="fin-categories-edit">
          {overview.categories
            .filter((item) => item.kind === form.kind)
            .map((item) => (
              <option key={item.id} value={item.path} />
            ))}
        </datalist>
        <footer>
          <button
            type="button"
            className="fin-danger"
            onClick={() => void remove()}
          >
            <Trash2 size={14} aria-hidden="true" /> 刪除
          </button>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button type="submit" className="fin-primary" disabled={busy}>
            儲存
          </button>
        </footer>
      </form>
    </div>
  );
}

function AccountsTab({
  overview,
  call,
  onSaved,
  onError,
  onShowAccount,
}: Shared & { onShowAccount: (id: string) => void }) {
  const [form, setForm] = useState({
    name: '',
    type: 'bank',
    currency: 'TWD',
    opening: '',
  });
  const [editing, setEditing] = useState<string>('');
  const [draft, setDraft] = useState({ name: '', type: 'bank', opening: '' });
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!form.name.trim()) return onError('請填寫帳戶名稱');
    const opening = form.opening.trim()
      ? form.opening.trim().startsWith('-')
        ? `-${cleanAmount(form.opening.trim().slice(1), form.currency)}`
        : cleanAmount(form.opening, form.currency)
      : '0';
    if (!opening || opening === '-') return onError('期初餘額格式不正確');
    try {
      await call('/accounts', {
        id: uniqueId(),
        name: form.name.trim(),
        type: form.type,
        currency: form.currency,
        opening,
      });
      setForm({ ...form, name: '', opening: '' });
      onSaved(`已建立帳戶「${form.name.trim()}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const update = async (
    account: Account,
    patch: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call('/accounts/update', { id: account.id, ...patch });
      setEditing('');
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const groups = ACCOUNT_TYPES.map(([type, label]) => ({
    type,
    label,
    accounts: overview.accounts.filter(
      (item) => item.type === type && !item.archived
    ),
  })).filter((group) => group.accounts.length);
  const archived = overview.accounts.filter((item) => item.archived);
  const row = (account: Account) =>
    editing === account.id ? (
      <li key={account.id} className="fin-account-edit">
        <input
          aria-label="帳戶名稱"
          value={draft.name}
          onChange={(event) => setDraft({ ...draft, name: event.target.value })}
        />
        <select
          aria-label="帳戶類型"
          value={draft.type}
          onChange={(event) => setDraft({ ...draft, type: event.target.value })}
        >
          {ACCOUNT_TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <input
          aria-label="期初餘額"
          inputMode="decimal"
          value={draft.opening}
          onChange={(event) =>
            setDraft({ ...draft, opening: event.target.value })
          }
        />
        <button
          type="button"
          className="fin-primary"
          onClick={() => void update(account, draft, `已更新「${draft.name}」`)}
        >
          儲存
        </button>
        <button type="button" onClick={() => setEditing('')}>
          取消
        </button>
      </li>
    ) : (
      <li key={account.id}>
        <button
          type="button"
          className="fin-account-main"
          onClick={() => onShowAccount(account.id)}
        >
          <span>
            <strong>{account.name}</strong>
            <small>
              {accountTypeLabel(account.type)} · {account.currency}
              {account.uncleared ? ` · ${account.uncleared} 筆未結清` : ''}
            </small>
          </span>
          <span className={account.balance < 0 ? 'fin-out' : ''}>
            {money(account.balance, account.currency)}
          </span>
        </button>
        <button
          type="button"
          aria-label={`編輯帳戶 ${account.name}`}
          onClick={() => {
            setEditing(account.id);
            setDraft({
              name: account.name,
              type: account.type,
              opening: amountText(account.opening, account.currency),
            });
          }}
        >
          <Pencil size={14} aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() =>
            void update(
              account,
              { archived: !account.archived },
              account.archived
                ? `已取消封存「${account.name}」`
                : `已封存「${account.name}」`
            )
          }
        >
          {account.archived ? '取消封存' : '封存'}
        </button>
        <button
          type="button"
          aria-label={`刪除帳戶 ${account.name}`}
          className="fin-danger"
          onClick={async () => {
            if (
              !window.confirm(
                `刪除帳戶「${account.name}」？只有沒有交易的帳戶可以刪除。`
              )
            )
              return;
            try {
              await call('/accounts/delete', { id: account.id });
              onSaved(`已刪除帳戶「${account.name}」`);
            } catch (reason) {
              onError(message(reason));
            }
          }}
        >
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </li>
    );
  return (
    <div className="fin-accounts">
      <form className="fin-quick" aria-label="新增帳戶" onSubmit={create}>
        <input
          aria-label="新帳戶名稱"
          placeholder="帳戶名稱（例如：玉山信用卡）"
          value={form.name}
          onChange={(event) => setForm({ ...form, name: event.target.value })}
        />
        <select
          aria-label="新帳戶類型"
          value={form.type}
          onChange={(event) => setForm({ ...form, type: event.target.value })}
        >
          {ACCOUNT_TYPES.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <select
          aria-label="幣別"
          value={form.currency}
          onChange={(event) =>
            setForm({ ...form, currency: event.target.value })
          }
        >
          {['TWD', 'USD', 'JPY'].map((value) => (
            <option key={value}>{value}</option>
          ))}
        </select>
        <input
          aria-label="新帳戶期初餘額"
          inputMode="decimal"
          placeholder="期初餘額（信用卡欠款為負數）"
          value={form.opening}
          onChange={(event) =>
            setForm({ ...form, opening: event.target.value })
          }
        />
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 新增帳戶
        </button>
      </form>
      {groups.map((group) => (
        <section key={group.type} aria-label={group.label}>
          <h2>
            {group.label}
            <small>
              {Object.entries(
                group.accounts.reduce<Record<string, number>>((sum, item) => {
                  sum[item.currency] = (sum[item.currency] ?? 0) + item.balance;
                  return sum;
                }, {})
              )
                .map(([currency, balance]) => money(balance, currency))
                .join(' · ')}
            </small>
          </h2>
          <ul className="fin-account-rows">{group.accounts.map(row)}</ul>
        </section>
      ))}
      {archived.length > 0 && (
        <details className="fin-archived">
          <summary>已封存（{archived.length}）</summary>
          <ul className="fin-account-rows">{archived.map(row)}</ul>
        </details>
      )}
    </div>
  );
}

function CategoriesTab({ overview, call, onSaved, onError }: Shared) {
  const [kind, setKind] = useState<'expense' | 'income'>('expense');
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState('');
  const tree = categoryTree(overview.categories, kind);
  const create = async (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return;
    try {
      await call('/categories', {
        id: uniqueId(),
        kind,
        name: name.trim(),
        parentId: parentId || null,
      });
      setName('');
      onSaved(`已新增分類「${name.trim()}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const rename = async (item: Category) => {
    const next = window
      .prompt('分類名稱（所有交易會一起改名）', item.name)
      ?.trim();
    if (!next || next === item.name) return;
    try {
      await call('/categories/update', { id: item.id, name: next });
      onSaved(`已改名為「${next}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const setIcon = async (item: Category) => {
    const icon = window.prompt('圖示（一個 emoji，留白清除）', item.icon);
    if (icon === null) return;
    try {
      await call('/categories/update', { id: item.id, icon: icon.trim() });
      onSaved('已更新圖示');
    } catch (reason) {
      onError(message(reason));
    }
  };
  const remove = async (item: Category) => {
    const target = window.prompt(
      `刪除「${item.path}」。原本的交易要移到哪個分類？（留白＝未分類）`,
      item.parentId ? item.path.split('/')[0] : ''
    );
    if (target === null) return;
    try {
      await call('/categories/delete', { id: item.id, moveTo: target.trim() });
      onSaved(`已刪除「${item.path}」`);
    } catch (reason) {
      onError(message(reason));
    }
  };
  const actions = (item: Category) => (
    <span className="fin-category-actions">
      <button
        type="button"
        aria-label={`改名 ${item.path}`}
        onClick={() => void rename(item)}
      >
        <Pencil size={13} aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`圖示 ${item.path}`}
        onClick={() => void setIcon(item)}
      >
        {item.icon || '☺'}
      </button>
      <button
        type="button"
        className="fin-danger"
        aria-label={`刪除 ${item.path}`}
        onClick={() => void remove(item)}
      >
        <Trash2 size={13} aria-hidden="true" />
      </button>
    </span>
  );
  return (
    <div className="fin-categories">
      <div className="fin-kinds" role="tablist" aria-label="分類類型">
        {(
          [
            ['expense', '支出分類'],
            ['income', '收入分類'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={kind === key}
            onClick={() => setKind(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <form className="fin-quick" aria-label="新增分類" onSubmit={create}>
        <input
          aria-label="新分類名稱"
          placeholder="分類名稱"
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <select
          aria-label="上層分類"
          value={parentId}
          onChange={(event) => setParentId(event.target.value)}
        >
          <option value="">（第一層）</option>
          {tree.map((item) => (
            <option key={item.id} value={item.id}>
              {item.name} 底下
            </option>
          ))}
        </select>
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 新增分類
        </button>
      </form>
      {tree.length ? (
        <ul className="fin-category-tree">
          {tree.map((item) => (
            <li key={item.id}>
              <div>
                <span>
                  {item.icon && <span aria-hidden="true">{item.icon} </span>}
                  {item.name}
                </span>
                {actions(item)}
              </div>
              {item.children.length > 0 && (
                <ul>
                  {item.children.map((child) => (
                    <li key={child.id}>
                      <div>
                        <span>
                          {child.icon && (
                            <span aria-hidden="true">{child.icon} </span>
                          )}
                          {child.name}
                        </span>
                        {actions(child)}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="fin-empty">
          還沒有分類。記帳時輸入的新分類也會出現在這裡。
        </p>
      )}
    </div>
  );
}

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  const at = new Date(y, m - 1 + by, 1);
  return `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}`;
};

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
