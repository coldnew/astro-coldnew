import {
  FilePlus2,
  House,
  LayoutDashboard,
  List,
  PanelLeft,
  Plus,
  Search,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { FinanceTab } from './FinanceApp';
import '../../styles/cms-ios.css';

type Props = {
  sidebarOpen: boolean;
  onPages: () => void;
  onSearch: () => void;
  onNew: () => void;
  onHome: () => void;
  disabled?: boolean;
};

/**
 * iPhone tab bar, home first: the four things reached for most, at the bottom where a
 * thumb can reach them. CSS shows it only on touch phones and hides it while
 * the keyboard is up, so it never covers the text being typed.
 */
export function MobileTabBar({
  sidebarOpen,
  onPages,
  onSearch,
  onNew,
  onHome,
  disabled,
}: Props) {
  return (
    <nav className="cms-tabbar" aria-label="快速操作">
      <button type="button" disabled={disabled} onClick={onHome}>
        <House size={22} aria-hidden="true" />
        <span>首頁</span>
      </button>
      <button
        type="button"
        aria-pressed={sidebarOpen}
        aria-controls="notes-sidebar"
        onClick={onPages}
      >
        <PanelLeft size={22} aria-hidden="true" />
        <span>頁面</span>
      </button>
      <button type="button" aria-haspopup="dialog" onClick={onSearch}>
        <Search size={22} aria-hidden="true" />
        <span>搜尋</span>
      </button>
      <button type="button" disabled={disabled} onClick={onNew}>
        <FilePlus2 size={22} aria-hidden="true" />
        <span>新筆記</span>
      </button>
    </nav>
  );
}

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
