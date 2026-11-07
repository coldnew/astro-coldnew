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
import { CURRENCY_LIST } from '../../../scripts/finance-currencies.mjs';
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
import {
  ACCOUNT_TYPES,
  accountTypeLabel,
  amountText,
  type Category,
  categoryTree,
  cleanAmount,
  DECIMALS,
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

type Account = {
  id: string;
  name: string;
  currency: string;
  opening: number;
  type: string;
  archived: number;
  sort: number;
  balance: number;
  /** Market value of an investment account's holdings. */
  invested?: number;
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
  baseCurrency: string;
  rates: Record<string, { rate: string; date: string; source: string }>;
  total: {
    assets: number;
    liabilities: number;
    net: number;
    missing: string[];
  };
  rules: { id: string; keyword: string; kind: string; category: string }[];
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

type Shared = {
  workspace: string;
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
  const [toAmount, setToAmount] = useState('');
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
    if (touched.current) return;
    if (!known) {
      // A new payee: a matching rule suggests the category.
      const needle = value.toLowerCase();
      const rule = overview.rules.find(
        (item) =>
          (!item.kind || item.kind === kind) &&
          needle.includes(item.keyword.toLowerCase())
      );
      if (rule && kind !== 'transfer') setCategory(rule.category);
      return;
    }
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
    const target = open.find((item) => item.id === toAccountId);
    const crossing =
      kind === 'transfer' && target && target.currency !== currency;
    const arrived = crossing ? cleanAmount(toAmount, target.currency) : '';
    if (crossing && !arrived)
      return onError(`請輸入轉入的 ${target.currency} 金額`);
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
        toAmount: crossing ? arrived : undefined,
        date,
        tags,
        memo,
      });
      onSaved(
        `已記一筆：${payee || (kind === 'transfer' ? '轉帳' : category || '未分類')} ${money(Math.round(Number(value) * 10 ** (currency === 'JPY' ? 0 : 2)), currency)}`
      );
      setAmount('');
      setToAmount('');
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
            .filter((item) => item.id !== accountId)
            .map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.currency !== currency ? `（${item.currency}）` : ''}
              </option>
            ))}
        </select>
      )}
      {kind === 'transfer' &&
        (() => {
          const target = open.find((item) => item.id === toAccountId);
          return target && target.currency !== currency ? (
            <input
              aria-label="轉入金額"
              inputMode="decimal"
              placeholder={`轉入金額（${target.currency}）`}
              value={toAmount}
              onChange={(event) => setToAmount(event.target.value)}
            />
          ) : null;
        })()}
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
    onShowBills: () => void;
    onOpenPage: (path: string) => void;
  }
) {
  const { overview, call, version, onShowAccount } = props;
  const [month, setMonth] = useState<Entry[]>([]);
  const [due, setDue] = useState<Occurrence[]>([]);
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
    call<{ upcoming: Occurrence[] }>('/schedules', undefined, { days: '7' })
      .then((data) => setDue(data.upcoming))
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
      {currencies.length > 1 && (
        <div className="fin-total" role="group" aria-label="合計淨資產">
          合計淨資產（{overview.baseCurrency}）
          <strong>{money(overview.total.net, overview.baseCurrency)}</strong>
          {overview.total.missing.length > 0 && (
            <small className="fin-out">
              未計入 {overview.total.missing.join('、')}（請在「帳戶」設定匯率）
            </small>
          )}
        </div>
      )}
      <div className="fin-metrics" role="group" aria-label="總覽">
        {currencies.map((currency) => {
          const own = open.filter((item) => item.currency === currency);
          const assets = own
            .filter((item) => !isLiability(item.type))
            .reduce(
              (sum, item) => sum + item.balance + (item.invested ?? 0),
              0
            );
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
      {due.length > 0 && (
        <section className="fin-due-summary" aria-labelledby="fin-due-title">
          <div className="fin-section-head">
            <h2 id="fin-due-title">即將到期</h2>
            <button type="button" onClick={props.onShowBills}>
              看全部帳單
            </button>
          </div>
          <ul className="fin-recent">
            {due.slice(0, 6).map((item) => (
              <li key={`${item.scheduleId}-${item.date}`}>
                <span>
                  <strong
                    className={item.status === 'overdue' ? 'fin-out' : ''}
                  >
                    {item.payee || item.category || '轉帳'}
                  </strong>
                  <small>
                    {item.date}
                    {item.status === 'overdue'
                      ? ' · 已逾期'
                      : item.status === 'due'
                        ? ' · 今天'
                        : ''}
                  </small>
                </span>
                <span>
                  {money(
                    item.kind === 'expense' ? -item.amount : item.amount,
                    item.currency
                  )}
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="fin-columns">
        <section aria-labelledby="fin-accounts-title">
          <h2 id="fin-accounts-title">帳戶</h2>
          <ul className="fin-account-list">
            {open.map((item) => (
              <li key={item.id}>
                <button type="button" onClick={() => onShowAccount(item.id)}>
                  <span>
                    <strong>{item.name}</strong>
                    <small>
                      {accountTypeLabel(item.type)}
                      {item.invested
                        ? ` · 現金 ${money(item.balance, item.currency)} · 市值 ${money(item.invested, item.currency)}`
                        : ''}
                    </small>
                  </span>
                  <span className={item.balance < 0 ? 'fin-out' : ''}>
                    {money(item.balance + (item.invested ?? 0), item.currency)}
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
  const {
    overview,
    call,
    version,
    onSaved,
    onError,
    accountFilter,
    workspace,
  } = props;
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
  const [importing, setImporting] = useState(false);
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
      <div className="fin-category-actions fin-io">
        <button type="button" onClick={() => setImporting(true)}>
          匯入 CSV
        </button>
        <button
          type="button"
          disabled={!entries.length}
          onClick={() => {
            const rows: (string | number)[][] = [
              [
                '日期',
                '類型',
                '對象',
                '分類',
                '帳戶',
                '轉入帳戶',
                '金額',
                '幣別',
                '狀態',
                '標籤',
                '備註',
              ],
              ...entries.map((entry) => [
                entry.date,
                {
                  income: '收入',
                  expense: '支出',
                  transfer: '轉帳',
                  trade: '投資',
                }[entry.kind],
                entry.payee,
                entryCategory(entry),
                accountName(entry.accountId),
                entry.toAccountId ? accountName(entry.toAccountId) : '',
                amountText(
                  signedAmount(entry, accountFilter || undefined) ||
                    entry.amount,
                  entry.currency
                ),
                entry.currency,
                STATUS_LABELS[entry.status],
                entry.tags,
                entry.memo,
              ]),
            ];
            const link = document.createElement('a');
            link.href = URL.createObjectURL(
              new Blob([reportCsv(rows)], { type: 'text/csv' })
            );
            link.download = `交易-${range.from || '全部'}-${range.to || ''}.csv`;
            link.click();
            URL.revokeObjectURL(link.href);
          }}
        >
          匯出 CSV
        </button>
      </div>
      {importing && (
        <ImportDialog
          overview={overview}
          call={call}
          onClose={() => setImporting(false)}
          onDone={(text) => {
            setImporting(false);
            refresh(text);
          }}
          onError={onError}
        />
      )}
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
                  // The filtered account's side of a cross-currency transfer.
                  const shownCurrency =
                    accountFilter &&
                    entry.toAccountId === accountFilter &&
                    entry.toCurrency
                      ? entry.toCurrency
                      : entry.currency;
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
                        {entry.receipts?.length ? (
                          <small>📎 {entry.receipts.length} 張收據</small>
                        ) : null}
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
                          shownCurrency
                        )}
                        {entry.toCurrency &&
                          entry.toCurrency !== entry.currency &&
                          !accountFilter && (
                            <small>
                              → {money(entry.toAmount ?? 0, entry.toCurrency)}
                            </small>
                          )}
                      </td>
                      {accountFilter && (
                        <td className="fin-num">
                          {entry.balance == null
                            ? ''
                            : money(entry.balance, shownCurrency)}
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
                        ) : entry.kind === 'trade' || entry.tradeId ? (
                          <small
                            className="fin-muted"
                            title="投資買賣請在「投資」分頁修改"
                          >
                            投資
                          </small>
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
          workspace={workspace}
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
  workspace,
  overview,
  call,
  onClose,
  onSaved,
  onError,
}: {
  entry: Entry;
  workspace: string;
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
    toAmount:
      entry.toCurrency && entry.toAmount != null
        ? amountText(entry.toAmount, entry.toCurrency)
        : '',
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
      const linked = pageTitle.trim()
        ? pages.find((page) => page.title === pageTitle.trim())
        : null;
      if (pageTitle.trim() && !linked) {
        setBusy(false);
        return onError(`找不到標題為「${pageTitle.trim()}」的筆記`);
      }
      await call('/transactions/update', {
        id: entry.id,
        revision: entry.revision,
        ...form,
        pageId: linked?.id ?? '',
        amount,
        toAccountId: form.kind === 'transfer' ? form.toAccountId : null,
        toAmount: (() => {
          const target = overview.accounts.find(
            (item) => item.id === form.toAccountId
          );
          return form.kind === 'transfer' &&
            target &&
            target.currency !== currency
            ? cleanAmount(form.toAmount, target.currency)
            : undefined;
        })(),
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
  // Notes this transaction can be linked to, by title.
  const [pages, setPages] = useState<{ id: string; title: string }[]>([]);
  const [pageTitle, setPageTitle] = useState(entry.pageTitle ?? '');
  const [receipts, setReceipts] = useState(entry.receipts ?? []);
  useEffect(() => {
    fetch('/api/workspace/pages', { cache: 'no-store' })
      .then((response) => response.json())
      .then((data) =>
        setPages(
          (data.posts ?? [])
            .filter(
              (page: { workspaceId: string; deletedAt?: string }) =>
                page.workspaceId === workspace && !page.deletedAt
            )
            .map((page: { id: string; title: string }) => ({
              id: page.id,
              title: page.title,
            }))
        )
      )
      .catch(() => {});
  }, [workspace]);
  const uploadReceipt = async (file: File) => {
    const response = await fetch(
      `/api/workspace/finance/receipts/upload?${new URLSearchParams({ workspace, transactionId: entry.id, name: file.name })}`,
      { method: 'POST', body: file }
    );
    const data = await response.json();
    if (!response.ok) return onError(data.error || '收據上傳失敗');
    setReceipts(data.entry.receipts);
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
                  .filter((item) => item.id !== form.accountId)
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.currency !== currency ? `（${item.currency}）` : ''}
                    </option>
                  ))}
              </select>
            </label>
          )}
          {form.kind === 'transfer' &&
            overview.accounts.find((item) => item.id === form.toAccountId)
              ?.currency !== currency &&
            form.toAccountId && (
              <label>
                轉入金額（
                {
                  overview.accounts.find((item) => item.id === form.toAccountId)
                    ?.currency
                }
                ）
                <input
                  inputMode="decimal"
                  value={form.toAmount}
                  onChange={(event) => set({ toAmount: event.target.value })}
                />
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
        <div className="fin-dialog-grid">
          <label className="fin-wide">
            關聯筆記
            <input
              list="fin-pages"
              placeholder="輸入筆記標題（留白＝不關聯）"
              value={pageTitle}
              onChange={(event) => setPageTitle(event.target.value)}
            />
          </label>
        </div>
        <datalist id="fin-pages">
          {pages.map((page) => (
            <option key={page.id} value={page.title} />
          ))}
        </datalist>
        <fieldset className="fin-receipts">
          <legend>收據</legend>
          {receipts.length > 0 && (
            <ul>
              {receipts.map((receipt) => (
                <li key={receipt.file}>
                  <a
                    href={`/api/workspace/finance/receipt?${new URLSearchParams({ workspace, file: receipt.file })}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {receipt.name}
                  </a>
                  <button
                    type="button"
                    aria-label={`移除收據 ${receipt.name}`}
                    onClick={async () => {
                      try {
                        await call('/receipts/delete', {
                          transactionId: entry.id,
                          file: receipt.file,
                        });
                        setReceipts(
                          receipts.filter((item) => item.file !== receipt.file)
                        );
                      } catch (reason) {
                        onError(message(reason));
                      }
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
            aria-label="上傳收據"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void uploadReceipt(file);
            }}
          />
        </fieldset>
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
  const [reconciling, setReconciling] = useState<Account | null>(null);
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
        <button type="button" onClick={() => setReconciling(account)}>
          對帳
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
          {CURRENCY_LIST.map(([code, , name]) => (
            <option key={code} value={code}>
              {code} {name}
            </option>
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
      {reconciling && (
        <ReconcileDialog
          account={reconciling}
          call={call}
          onClose={() => setReconciling(null)}
          onDone={(text) => {
            setReconciling(null);
            onSaved(text);
          }}
          onError={onError}
        />
      )}
      <RatesSection
        overview={overview}
        call={call}
        onSaved={onSaved}
        onError={onError}
      />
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
      <RulesSection
        overview={overview}
        call={call}
        onSaved={onSaved}
        onError={onError}
      />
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

type Schedule = {
  id: string;
  kind: Entry['kind'];
  payee: string;
  category: string;
  memo: string;
  tags: string;
  accountId: string;
  toAccountId: string | null;
  amount: number;
  currency: string;
  frequency: 'day' | 'week' | 'month' | 'year';
  interval: number;
  startDate: string;
  endDate: string;
  autoPost: number;
  active: number;
  next: string | null;
  recorded: number;
};
type Occurrence = {
  scheduleId: string;
  date: string;
  status: 'overdue' | 'due' | 'upcoming';
  kind: Entry['kind'];
  payee: string;
  category: string;
  accountId: string;
  toAccountId: string | null;
  amount: number;
  currency: string;
  autoPost: number;
};
const FREQUENCIES: [Schedule['frequency'], string][] = [
  ['day', '天'],
  ['week', '週'],
  ['month', '個月'],
  ['year', '年'],
];
export const frequencyLabel = (frequency: string, interval: number) => {
  const unit = FREQUENCIES.find(([key]) => key === frequency)?.[1] ?? frequency;
  if (interval === 1)
    return (
      { day: '每天', week: '每週', month: '每月', year: '每年' }[frequency] ??
      unit
    );
  return `每 ${interval} ${unit}`;
};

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

type RateRow = {
  base: string;
  currency: string;
  date: string;
  rate: string;
  source: string;
};
/** The base currency, and rates for the other currencies accounts use. */
function RatesSection({
  overview,
  call,
  onSaved,
  onError,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'onError'>) {
  const base = overview.baseCurrency;
  const used = [
    ...new Set(overview.accounts.map((item) => item.currency)),
  ].filter((code) => code !== base);
  const [rows, setRows] = useState<RateRow[]>([]);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: local and base mean reload
  useEffect(() => {
    call<{ rates: RateRow[] }>('/rates')
      .then((data) => setRows(data.rates))
      .catch((reason) => onError(message(reason)));
  }, [call, local, base]);
  const run = async (
    route: string,
    payload: Record<string, unknown>,
    text: string
  ) => {
    try {
      await call(route, payload);
      setLocal((n) => n + 1);
      onSaved(text);
    } catch (reason) {
      onError(message(reason));
    }
  };
  return (
    <section className="fin-rates" aria-label="主幣別與匯率">
      <h2>主幣別與匯率</h2>
      <p className="fin-muted">
        合計淨資產以主幣別計算。匯率表示 1 單位外幣等於多少{base}。
      </p>
      <label className="fin-check">
        主幣別
        <select
          aria-label="主幣別"
          value={base}
          onChange={(event) =>
            void run(
              '/settings',
              { baseCurrency: event.target.value },
              `主幣別改為 ${event.target.value}`
            )
          }
        >
          {CURRENCY_LIST.map(([code, , name]) => (
            <option key={code} value={code}>
              {code} {name}
            </option>
          ))}
        </select>
      </label>
      {used.length > 0 ? (
        <>
          <ul className="fin-account-rows">
            {used.map((code) => {
              const latest = rows.find((row) => row.currency === code);
              return (
                <li key={code}>
                  <span className="fin-account-main">
                    <span>
                      <strong>
                        1 {code} = {latest ? latest.rate : '—'} {base}
                      </strong>
                      <small>
                        {latest
                          ? `${latest.date} · ${latest.source}`
                          : '尚未設定匯率，這個幣別不會計入合計'}
                      </small>
                    </span>
                  </span>
                  <input
                    aria-label={`${code} 匯率`}
                    inputMode="decimal"
                    placeholder="今日匯率"
                    value={draft[code] ?? ''}
                    onChange={(event) =>
                      setDraft({ ...draft, [code]: event.target.value })
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      void run(
                        '/rates',
                        { currency: code, rate: draft[code] ?? '' },
                        `已設定 ${code} 匯率`
                      ).then(() => setDraft({ ...draft, [code]: '' }))
                    }
                  >
                    設定
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            type="button"
            onClick={() =>
              void (async () => {
                try {
                  const result = await call<{ saved: number }>('/rates/fetch', {
                    currencies: used,
                  });
                  setLocal((n) => n + 1);
                  onSaved(`已取得 ${result.saved} 個幣別的今日匯率`);
                } catch (reason) {
                  onError(message(reason));
                }
              })()
            }
          >
            取得今日匯率
          </button>{' '}
          <small className="fin-muted">
            <a
              href="https://www.exchangerate-api.com"
              target="_blank"
              rel="noopener noreferrer"
            >
              Rates By Exchange Rate API
            </a>
            （每日更新，只傳送主幣別代碼）
          </small>
        </>
      ) : (
        <p className="fin-muted">帳戶都是{base}，不需要匯率。</p>
      )}
    </section>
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

/** Ticks transactions until the cleared balance matches a statement. */
function ReconcileDialog({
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
      await call('/transactions/status', {
        ids: [entry.id],
        status: entry.status === 'cleared' ? 'uncleared' : 'cleared',
      });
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

type ImportPreview = {
  header: string[];
  mapping: Record<string, number>;
  rows: {
    line: number;
    date: string;
    kind: 'income' | 'expense' | null;
    amount: string;
    payee: string;
    category: string;
    error: string;
    status: 'new' | 'duplicate' | 'error';
  }[];
};
const IMPORT_FIELDS: [string, string][] = [
  ['date', '日期'],
  ['amount', '金額（正負號）'],
  ['expense', '支出金額'],
  ['income', '收入金額'],
  ['payee', '對象／摘要'],
  ['category', '分類'],
  ['memo', '備註'],
  ['tags', '標籤'],
];

/** Statement CSV → preview with column mapping, duplicates and errors → import. */
function ImportDialog({
  overview,
  call,
  onClose,
  onDone,
  onError,
}: {
  overview: Overview;
  call: ReturnType<typeof useFinance>;
  onClose: () => void;
  onDone: (text: string) => void;
  onError: (error: string) => void;
}) {
  const open = overview.accounts.filter((item) => !item.archived);
  const [accountId, setAccountId] = useState(open[0]?.id ?? '');
  const [file, setFile] = useState<{ name: string; text: string } | null>(null);
  const [mapping, setMapping] = useState<Record<string, number> | null>(null);
  const [dateFormat, setDateFormat] = useState('auto');
  const [sign, setSign] = useState('income-positive');
  const [preview, setPreview] = useState<ImportPreview>();
  const [history, setHistory] = useState<
    {
      id: string;
      fileName: string;
      createdAt: string;
      count: number;
      accountId: string;
    }[]
  >([]);
  const [busy, setBusy] = useState(false);
  const [local, setLocal] = useState(0);
  // biome-ignore lint/correctness/useExhaustiveDependencies: local means reload
  useEffect(() => {
    call<{ imports: typeof history }>('/imports')
      .then((data) => setHistory(data.imports))
      .catch(() => {});
  }, [call, local]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: options by value
  useEffect(() => {
    if (!file || !accountId) return;
    let live = true;
    call<ImportPreview>('/import/preview', {
      accountId,
      csv: file.text,
      ...(mapping ? { mapping } : {}),
      dateFormat,
      sign,
    })
      .then((data) => {
        if (!live) return;
        setPreview(data);
        if (!mapping) setMapping(data.mapping);
      })
      .catch((reason) => live && onError(message(reason)));
    return () => {
      live = false;
    };
  }, [call, file, accountId, JSON.stringify(mapping), dateFormat, sign]);
  const counts = preview
    ? {
        new: preview.rows.filter((row) => row.status === 'new').length,
        duplicate: preview.rows.filter((row) => row.status === 'duplicate')
          .length,
        error: preview.rows.filter((row) => row.status === 'error').length,
      }
    : null;
  const currency =
    open.find((item) => item.id === accountId)?.currency ?? 'TWD';
  return (
    <div className="fin-dialog-backdrop">
      <div
        className="fin-dialog fin-import"
        role="dialog"
        aria-modal="true"
        aria-label="匯入 CSV"
      >
        <header>
          <h2>匯入對帳單 CSV</h2>
          <button type="button" aria-label="關閉" onClick={onClose}>
            <X size={16} aria-hidden="true" />
          </button>
        </header>
        <div className="fin-dialog-grid">
          <label>
            匯入到帳戶
            <select
              value={accountId}
              onChange={(event) => setAccountId(event.target.value)}
            >
              {open.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            CSV 檔案
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              aria-label="CSV 檔案"
              onChange={async (event) => {
                const chosen = event.target.files?.[0];
                if (!chosen) return;
                setMapping(null);
                setPreview(undefined);
                setFile({ name: chosen.name, text: await chosen.text() });
              }}
            />
          </label>
          <label>
            日期格式
            <select
              aria-label="日期格式"
              value={dateFormat}
              onChange={(event) => setDateFormat(event.target.value)}
            >
              <option value="auto">自動判斷</option>
              <option value="ymd">年/月/日</option>
              <option value="roc">民國年/月/日</option>
              <option value="mdy">月/日/年</option>
              <option value="dmy">日/月/年</option>
            </select>
          </label>
          <label>
            單一金額欄的正負
            <select
              aria-label="金額正負"
              value={sign}
              onChange={(event) => setSign(event.target.value)}
            >
              <option value="income-positive">正數是收入（存入）</option>
              <option value="expense-positive">
                正數是支出（例如信用卡帳單）
              </option>
            </select>
          </label>
        </div>
        {preview && mapping && (
          <>
            <fieldset className="fin-mapping">
              <legend>欄位對應</legend>
              {IMPORT_FIELDS.map(([field, label]) => (
                <label key={field}>
                  {label}
                  <select
                    aria-label={`欄位 ${label}`}
                    value={mapping[field] ?? -1}
                    onChange={(event) =>
                      setMapping({
                        ...mapping,
                        [field]: Number(event.target.value),
                      })
                    }
                  >
                    <option value={-1}>（不使用）</option>
                    {preview.header.map((name, index) => (
                      // biome-ignore lint/suspicious/noArrayIndexKey: header names can repeat
                      <option key={index} value={index}>
                        {name || `第 ${index + 1} 欄`}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </fieldset>
            {counts && (
              <p role="status" className="fin-summary">
                新交易 {counts.new} 筆 · 已存在（略過）{counts.duplicate} 筆
                {counts.error
                  ? ` · 無法辨識 ${counts.error} 筆（需修正對應或格式才能匯入）`
                  : ''}
              </p>
            )}
            <div className="fin-table-scroll fin-import-preview">
              <table className="fin-table" aria-label="匯入預覽">
                <thead>
                  <tr>
                    <th scope="col">列</th>
                    <th scope="col">日期</th>
                    <th scope="col">對象</th>
                    <th scope="col">分類</th>
                    <th scope="col" className="fin-num">
                      金額
                    </th>
                    <th scope="col">狀態</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 200).map((row) => (
                    <tr
                      key={row.line}
                      className={
                        row.status === 'duplicate' ? 'fin-deleted' : undefined
                      }
                    >
                      <td>{row.line}</td>
                      <td>{row.date || '—'}</td>
                      <td>{row.payee}</td>
                      <td>{row.category || '未分類'}</td>
                      <td
                        className={`fin-num ${row.kind === 'expense' ? 'fin-out' : 'fin-in'}`}
                      >
                        {row.amount
                          ? `${row.kind === 'expense' ? '-' : ''}${row.amount} ${currency}`
                          : ''}
                      </td>
                      <td
                        className={
                          row.status === 'error' ? 'fin-out' : undefined
                        }
                      >
                        {row.status === 'new'
                          ? '新'
                          : row.status === 'duplicate'
                            ? '已存在'
                            : row.error}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {history.length > 0 && (
          <details className="fin-archived">
            <summary>匯入紀錄（{history.length}）</summary>
            <ul className="fin-account-rows">
              {history.map((item) => (
                <li key={item.id}>
                  <span className="fin-account-main">
                    <span>
                      <strong>{item.fileName || '（未命名）'}</strong>
                      <small>
                        {new Date(item.createdAt).toLocaleString('zh-TW')} ·{' '}
                        {item.count} 筆 ·{' '}
                        {
                          overview.accounts.find((a) => a.id === item.accountId)
                            ?.name
                        }
                      </small>
                    </span>
                  </span>
                  <button
                    type="button"
                    className="fin-danger"
                    onClick={async () => {
                      if (
                        !window.confirm(
                          `撤銷「${item.fileName}」匯入的 ${item.count} 筆交易？`
                        )
                      )
                        return;
                      try {
                        const result = await call<{ removed: number }>(
                          '/imports/undo',
                          { id: item.id }
                        );
                        setLocal((n) => n + 1);
                        onDone(`已撤銷匯入，移除 ${result.removed} 筆`);
                      } catch (reason) {
                        onError(message(reason));
                      }
                    }}
                  >
                    撤銷
                  </button>
                </li>
              ))}
            </ul>
          </details>
        )}
        <footer>
          <span />
          <button type="button" onClick={onClose}>
            取消
          </button>
          <button
            type="button"
            className="fin-primary"
            disabled={busy || !counts || !counts.new || counts.error > 0}
            onClick={async () => {
              if (!file) return;
              setBusy(true);
              try {
                const result = await call<{
                  imported: number;
                  skipped: number;
                }>('/import/commit', {
                  accountId,
                  csv: file.text,
                  mapping,
                  dateFormat,
                  sign,
                  fileName: file.name,
                });
                onDone(
                  `已匯入 ${result.imported} 筆，略過 ${result.skipped} 筆已存在的交易`
                );
              } catch (reason) {
                onError(message(reason));
              } finally {
                setBusy(false);
              }
            }}
          >
            匯入 {counts?.new ?? 0} 筆
          </button>
        </footer>
      </div>
    </div>
  );
}

/** Keyword → category rules for new payees, imports and old transactions. */
function RulesSection({
  overview,
  call,
  onSaved,
  onError,
}: Pick<Shared, 'overview' | 'call' | 'onSaved' | 'onError'>) {
  const [form, setForm] = useState({ keyword: '', kind: '', category: '' });
  const run = async <T,>(
    route: string,
    payload: Record<string, unknown>,
    text: (data: T) => string
  ) => {
    try {
      const data = await call<T>(route, payload);
      onSaved(text(data));
      return true;
    } catch (reason) {
      onError(message(reason));
      return false;
    }
  };
  return (
    <section className="fin-rules" aria-label="分類規則">
      <h2>分類規則</h2>
      <p className="fin-muted">
        對象或備註含有關鍵字時自動選分類：記帳時的新對象、CSV
        匯入，以及「套用」到現有的未分類交易。
      </p>
      <form
        className="fin-quick"
        aria-label="新增分類規則"
        onSubmit={async (event) => {
          event.preventDefault();
          if (
            await run(
              '/rules',
              form,
              () => `已新增規則「${form.keyword}」→ ${form.category}`
            )
          )
            setForm({ keyword: '', kind: '', category: '' });
        }}
      >
        <input
          aria-label="關鍵字"
          placeholder="關鍵字（例如：全聯）"
          value={form.keyword}
          onChange={(event) =>
            setForm({ ...form, keyword: event.target.value })
          }
        />
        <select
          aria-label="規則類型"
          value={form.kind}
          onChange={(event) => setForm({ ...form, kind: event.target.value })}
        >
          <option value="">收入與支出</option>
          <option value="expense">只限支出</option>
          <option value="income">只限收入</option>
        </select>
        <input
          aria-label="規則分類"
          placeholder="分類"
          list="fin-rule-categories"
          value={form.category}
          onChange={(event) =>
            setForm({ ...form, category: event.target.value })
          }
        />
        <button type="submit" className="fin-primary">
          <Plus size={15} aria-hidden="true" /> 新增規則
        </button>
        <datalist id="fin-rule-categories">
          {overview.categories.map((item) => (
            <option key={item.id} value={item.path} />
          ))}
        </datalist>
      </form>
      {overview.rules.length > 0 && (
        <>
          <ul className="fin-account-rows">
            {overview.rules.map((rule) => (
              <li key={rule.id}>
                <span className="fin-account-main">
                  <span>
                    <strong>
                      「{rule.keyword}」→ {rule.category}
                    </strong>
                    <small>
                      {rule.kind === 'expense'
                        ? '只限支出'
                        : rule.kind === 'income'
                          ? '只限收入'
                          : '收入與支出'}
                    </small>
                  </span>
                </span>
                <button
                  type="button"
                  className="fin-danger"
                  aria-label={`刪除規則 ${rule.keyword}`}
                  onClick={() =>
                    void run(
                      '/rules/delete',
                      { id: rule.id },
                      () => `已刪除規則「${rule.keyword}」`
                    )
                  }
                >
                  <Trash2 size={14} aria-hidden="true" />
                </button>
              </li>
            ))}
          </ul>
          <button
            type="button"
            onClick={() =>
              void run<{ updated: number }>(
                '/rules/apply',
                {},
                (data) => `已依規則分類 ${data.updated} 筆未分類交易`
              )
            }
          >
            套用到未分類的交易
          </button>
        </>
      )}
    </section>
  );
}
