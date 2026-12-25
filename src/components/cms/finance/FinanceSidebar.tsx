import {
  ArrowLeftRight,
  ChartPie,
  FolderTree,
  Landmark,
  LayoutDashboard,
  Receipt,
  Target,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import { money } from '../finance-app-model';
import { FINANCE_TAB_LABELS, type FinanceTab } from '../finance-tabs';
import { accountGroups, accountWorth } from './account-list';
import type { Overview } from './finance-types';

const ICONS: Record<FinanceTab, typeof Wallet> = {
  overview: LayoutDashboard,
  transactions: ArrowLeftRight,
  budgets: Wallet,
  goals: Target,
  bills: Receipt,
  investments: TrendingUp,
  reports: ChartPie,
  accounts: Landmark,
  categories: FolderTree,
};

/** 帳本's own sidebar: its sections, then every open account with its balance (as YNAB or Actual list them). */
export function FinanceSidebar({
  tab,
  overview,
  onTab,
  onAccount,
}: {
  tab: FinanceTab;
  overview?: Overview;
  onTab: (tab: FinanceTab) => void;
  onAccount: (id: string) => void;
}) {
  return (
    <>
      <nav className="cms-side-nav" aria-label="帳本分頁">
        {FINANCE_TAB_LABELS.map(([key, label]) => {
          const Icon = ICONS[key];
          return (
            <button
              key={key}
              type="button"
              className="cms-home-nav"
              aria-current={tab === key ? 'page' : undefined}
              onClick={() => onTab(key)}
            >
              <Icon size={16} aria-hidden="true" /> {label}
            </button>
          );
        })}
      </nav>
      {overview &&
        accountGroups(overview.accounts).map((group) => (
          <details key={group.key} className="cms-side-section" open>
            <summary>{group.label}</summary>
            <ul className="fin-side-accounts" aria-label={group.label}>
              {group.accounts.map((account) => (
                <li key={account.id}>
                  <button type="button" onClick={() => onAccount(account.id)}>
                    <span>{account.name}</span>
                    <small
                      data-negative={accountWorth(account) < 0 || undefined}
                    >
                      {money(accountWorth(account), account.currency)}
                    </small>
                  </button>
                </li>
              ))}
            </ul>
          </details>
        ))}
    </>
  );
}
