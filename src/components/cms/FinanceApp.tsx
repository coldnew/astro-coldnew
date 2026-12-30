import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccountsTab } from './finance/AccountsTab';
import { BillsTab } from './finance/BillsTab';
import { BudgetsTab } from './finance/BudgetsTab';
import { CategoriesTab } from './finance/CategoriesTab';
import { FinanceSetup } from './finance/FinanceSetup';
import {
  cachedOverview,
  cacheOverview,
  discard,
  flush,
  outbox,
  unreachable,
} from './finance/finance-offline';
import { prefetchFinance } from './finance/finance-prefetch';
import type { Overview, TransactionFilter } from './finance/finance-types';
import { GoalsTab } from './finance/GoalsTab';
import {
  InvestmentAccount,
  type TradeDraft,
} from './finance/InvestmentAccount';
import { InvestmentsTab } from './finance/InvestmentsTab';
import { OverviewTab } from './finance/OverviewTab';
import { ReportsTab } from './finance/ReportsTab';
import { TransactionsTab } from './finance/TransactionsTab';
import { financeRequest, message, useFinance } from './finance/use-finance';
import { type FinanceTab, FINANCE_TAB_LABELS as TABS } from './finance-tabs';
import { LargeTitle } from './LargeTitle';
import { LINKED_QUERY } from './notes-history';
import { haptic } from './offline-photos';

/** Workspaces whose tabs were already prefetched this session. */
const prefetched = new Set<string>();

export { frequencyLabel } from './finance/schedules';

export type { FinanceTab } from './finance-tabs';

/**
 * The finance app: a full page like the Library or Tasks, for one
 * workspace's ledger (accounts, transactions, categories).
 */

export function FinanceApp({
  workspaceId,
  tab,
  onTab,
  onOpenPage,
  focusEntry = 0,
  standalone = false,
  home = 0,
  onOverview,
  openAccount,
}: {
  workspaceId: string;
  tab: FinanceTab;
  onTab: (tab: FinanceTab) => void;
  onOpenPage: (path: string) => void;
  /** Bumped by ⌘K「記一筆」to focus the quick entry. */
  focusEntry?: number;
  /** Running as 帳本: on a phone the bottom bar carries the main tabs. */
  standalone?: boolean;
  /** Bumped when the tab bar is tapped: close an open account or stock. */
  home?: number;
  /** The loaded ledger, for 帳本's sidebar. */
  onOverview?: (overview: Overview) => void;
  /** An account picked in the sidebar; `n` repeats a pick. */
  openAccount?: { id: string; n: number };
}) {
  const call = useFinance(workspaceId);
  const [overview, setOverview] = useState<Overview>();
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  // Showing the last overview kept on this device (FIN-OFF01).
  const [offline, setOffline] = useState(false);
  const [waiting, setWaiting] = useState(() => outbox(workspaceId));
  const [version, setVersion] = useState(0);
  const [accountFilter, setAccountFilter] = useState('');
  // 交易 opened from a 問帳本 answer: its filters, and a key to remount.
  // …or from ⌘K in another app: /finance?…&tab=transactions&q=…
  const [txFilter, setTxFilter] = useState<TransactionFilter | undefined>(
    () => {
      const text = LINKED_QUERY;
      return text ? { from: '', to: '', text } : undefined;
    }
  );
  const [txKey, setTxKey] = useState(0);
  // An investment account opened from 帳戶 (FIN-UX04).
  const [broker, setBroker] = useState('');
  // A holding opened from 投資's table, shown on its account's page.
  const [stock, setStock] = useState('');
  // A stock page's 買入／賣出, waiting in 投資's form.
  const [draft, setDraft] = useState<TradeDraft>();
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset on workspace change or a tab bar tap
  useEffect(() => {
    setBroker('');
    setStock('');
  }, [workspaceId, home]);
  useEffect(() => {
    if (tab !== 'accounts') {
      setBroker('');
      setStock('');
    }
    if (tab !== 'investments') setDraft(undefined);
    // One tab's error doesn't belong on the next one.
    setError('');
  }, [tab]);
  const tabsRef = useRef<HTMLDivElement>(null);
  const reload = useCallback(() => setVersion((n) => n + 1), []);
  useEffect(() => {
    if (!overview) return;
    const tabs = tabsRef.current;
    const active = tabs?.querySelector<HTMLElement>(`[data-fin-tab="${tab}"]`);
    if (!tabs || !active) return;
    const left =
      active.getBoundingClientRect().left -
      tabs.getBoundingClientRect().left +
      tabs.scrollLeft;
    if (left < tabs.scrollLeft) tabs.scrollLeft = left;
    else if (left + active.offsetWidth > tabs.scrollLeft + tabs.clientWidth)
      tabs.scrollLeft = left + active.offsetWidth - tabs.clientWidth;
  }, [tab, overview]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: version means reload
  useEffect(() => {
    let live = true;
    call<Overview>('/overview')
      .then((data) => {
        if (live) {
          setOverview(data);
          setOffline(false);
          setError('');
          cacheOverview(workspaceId, data);
          // FIN-OFF04: keep every tab's first screen for offline, once a session.
          if (!prefetched.has(workspaceId)) {
            prefetched.add(workspaceId);
            setTimeout(() => void prefetchFinance(workspaceId, data), 3000);
          }
        }
      })
      .catch((reason) => {
        if (!live) return;
        const kept = unreachable(reason)
          ? cachedOverview<Overview>(workspaceId)
          : undefined;
        if (kept) {
          setOverview(kept);
          setOffline(true);
        } else setError(message(reason));
      });
    return () => {
      live = false;
    };
  }, [call, version]);
  // Entries made offline go out when the server answers again.
  useEffect(() => {
    let running = false;
    const send = async () => {
      setWaiting(outbox(workspaceId));
      if (running || !outbox(workspaceId).some((item) => !item.error)) return;
      running = true;
      try {
        const sent = await flush(workspaceId, (route, payload) =>
          financeRequest(workspaceId, route, payload, {}, { queue: false })
        );
        if (sent) {
          setStatus(`已送出離線時記的 ${sent} 筆`);
          reload();
        }
      } finally {
        running = false;
        setWaiting(outbox(workspaceId));
      }
    };
    void send();
    const visible = () => document.visibilityState === 'visible' && send();
    const timer = setInterval(send, 30_000);
    window.addEventListener('online', send);
    window.addEventListener('finance-outbox', send);
    document.addEventListener('visibilitychange', visible);
    return () => {
      clearInterval(timer);
      window.removeEventListener('online', send);
      window.removeEventListener('finance-outbox', send);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [workspaceId, reload]);
  // Success notes float on phones (finance.css), so they clear themselves; errors stay.
  useEffect(() => {
    if (!status) return;
    const timer = window.setTimeout(() => setStatus(''), 4000);
    return () => window.clearTimeout(timer);
  }, [status]);
  const saved = (text: string) => {
    haptic('success');
    setStatus(text);
    reload();
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: report each new ledger only
  useEffect(() => {
    if (overview) onOverview?.(overview);
  }, [overview]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new sidebar pick
  useEffect(() => {
    if (!openAccount || !overview) return;
    // As showAccount below: an investment account opens its page, others their transactions.
    if (
      overview.accounts.find((item) => item.id === openAccount.id)?.type ===
      'investment'
    ) {
      setBroker(openAccount.id);
      onTab('accounts');
      return;
    }
    setAccountFilter(openAccount.id);
    onTab('transactions');
  }, [openAccount?.n]);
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
  // An investment account opens its own page, others their transactions.
  const showAccount = (id: string) => {
    if (
      overview.accounts.find((item) => item.id === id)?.type === 'investment'
    ) {
      setBroker(id);
      onTab('accounts');
      return;
    }
    setAccountFilter(id);
    onTab('transactions');
  };
  const shared = {
    overview,
    call,
    onSaved: saved,
    onError: setError,
    onShowAccounts: () => onTab('accounts'),
    onShowTransactions: (filter: TransactionFilter) => {
      setTxFilter(filter);
      setAccountFilter(filter.accountId ?? '');
      setTxKey((n) => n + 1);
      onTab('transactions');
    },
    version,
    workspace: workspaceId,
  };
  return (
    <section
      className="fin-app"
      aria-label="理財"
      data-standalone={standalone || undefined}
      data-tab={tab}
    >
      <LargeTitle title={TABS.find(([key]) => key === tab)?.[1] ?? '理財'} />
      <header className="fin-app-header">
        {/* The sidebar already names the workspace; the title names the tab (HIG07b). */}
        <h1>{TABS.find(([key]) => key === tab)?.[1] ?? '理財'}</h1>
      </header>
      <div
        ref={tabsRef}
        className="fin-tabs"
        role="tablist"
        aria-label="理財分頁"
      >
        {TABS.map(([key, label]) => (
          <button
            key={key}
            data-fin-tab={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => {
              setBroker('');
              setStock('');
              onTab(key);
            }}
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
      {(offline || waiting.length > 0) && (
        <section className="fin-offline" aria-label="離線">
          <p>
            {offline ? '離線：顯示上次的資料。' : ''}
            {waiting.length > 0
              ? `有 ${waiting.length} 筆等連線後送出。`
              : '記的帳會在連線後送出。'}
          </p>
          {waiting.some((item) => item.error) && (
            <ul>
              {waiting.map((item, index) =>
                item.error ? (
                  <li key={String(item.payload.id ?? item.at)}>
                    <span>
                      {String(
                        item.payload.payee ?? item.payload.text ?? '一筆'
                      )}
                      ：{item.error}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        discard(workspaceId, index);
                        setWaiting(outbox(workspaceId));
                      }}
                    >
                      捨棄
                    </button>
                  </li>
                ) : null
              )}
            </ul>
          )}
        </section>
      )}
      {tab === 'overview' && !overview.accounts.length && (
        <FinanceSetup {...shared} />
      )}
      {tab === 'overview' && overview.accounts.length > 0 && (
        <OverviewTab
          {...shared}
          focusEntry={focusEntry}
          onOpenPage={onOpenPage}
          onShowAccount={showAccount}
          onShowBills={() => onTab('bills')}
          onShowGoals={() => onTab('goals')}
          onShowBudgets={() => onTab('budgets')}
          onShowInvestments={() => onTab('investments')}
        />
      )}
      {tab === 'transactions' && (
        <TransactionsTab
          key={txKey}
          {...shared}
          initialFilter={txFilter}
          accountFilter={accountFilter}
          onAccountFilter={setAccountFilter}
          onOpenPage={onOpenPage}
        />
      )}
      {tab === 'accounts' &&
        (broker ? (
          <InvestmentAccount
            {...shared}
            key={`${broker}-${stock}`}
            accountId={broker}
            initialStock={stock}
            onBack={() => {
              setBroker('');
              setStock('');
            }}
            onTrade={(next) => {
              setDraft(next);
              onTab('investments');
            }}
          />
        ) : (
          <AccountsTab {...shared} onShowAccount={showAccount} />
        ))}
      {tab === 'budgets' && <BudgetsTab {...shared} />}
      {tab === 'goals' && <GoalsTab {...shared} />}
      {tab === 'bills' && <BillsTab {...shared} />}
      {tab === 'investments' && (
        <InvestmentsTab
          key={draft ? `${draft.symbol}-${draft.kind}` : ''}
          {...shared}
          draft={draft}
          onShowStock={(accountId, symbol) => {
            setBroker(accountId);
            setStock(symbol);
            onTab('accounts');
          }}
        />
      )}
      {tab === 'reports' && <ReportsTab {...shared} onOpenPage={onOpenPage} />}
      {tab === 'categories' && <CategoriesTab {...shared} />}
    </section>
  );
}
