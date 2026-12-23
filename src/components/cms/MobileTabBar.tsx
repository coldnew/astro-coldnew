import { LayoutDashboard, List, Plus, TrendingUp, Wallet } from 'lucide-react';
import type { FinanceTab } from './FinanceApp';
import '../../styles/cms-ios.css';

/** Tabs the 帳戶 button stands for; the in-page strip lists them there. */
const ACCOUNT_TABS: FinanceTab[] = [
  'accounts',
  'budgets',
  'goals',
  'bills',
  'reports',
  'categories',
];

/** 帳本's tab bar: four tabs with 記一筆 in the middle. */
export function FinanceTabBar({
  tab,
  onTab,
  onAdd,
}: {
  tab?: FinanceTab;
  onTab: (tab: FinanceTab) => void;
  onAdd: () => void;
}) {
  const item = (key: FinanceTab, label: string, Icon: typeof Wallet) => (
    <button
      type="button"
      aria-pressed={
        key === 'accounts' ? !!tab && ACCOUNT_TABS.includes(tab) : tab === key
      }
      onClick={() => onTab(key)}
    >
      <Icon size={22} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
  return (
    <nav className="cms-tabbar fin-tabbar" aria-label="帳本">
      {item('overview', '總覽', LayoutDashboard)}
      {item('transactions', '交易', List)}
      <button type="button" className="fin-tabbar-add" onClick={onAdd}>
        <Plus size={26} aria-hidden="true" />
        <span>記一筆</span>
      </button>
      {item('investments', '投資', TrendingUp)}
      {item('accounts', '帳戶', Wallet)}
    </nav>
  );
}
