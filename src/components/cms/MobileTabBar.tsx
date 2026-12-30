import {
  CircleCheck,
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
import { haptic } from './offline-photos';

type Props = {
  sidebarOpen: boolean;
  /** Which screen is showing, so its tab lights up. */
  active?: 'home' | 'tasks';
  onPages: () => void;
  onSearch: () => void;
  onNew: () => void;
  onHome: () => void;
  onTasks: () => void;
  disabled?: boolean;
};

/**
 * iPhone tab bar, laid out like 帳本's: home first and 新筆記 raised in the middle, at
 * the bottom where a thumb can reach them. CSS shows it only on touch phones and hides it while
 * the keyboard is up, so it never covers the text being typed.
 */
export function MobileTabBar({
  sidebarOpen,
  active,
  onPages,
  onSearch,
  onNew,
  onHome,
  onTasks,
  disabled,
}: Props) {
  return (
    <nav
      className="cms-tabbar"
      aria-label="快速操作"
      onClickCapture={() => haptic()}
    >
      <button
        type="button"
        aria-pressed={!sidebarOpen && active === 'home'}
        disabled={disabled}
        onClick={onHome}
      >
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
      <button
        type="button"
        className="cms-tabbar-add"
        disabled={disabled}
        onClick={onNew}
      >
        <Plus size={26} aria-hidden="true" />
        <span>新筆記</span>
      </button>
      <button type="button" aria-haspopup="dialog" onClick={onSearch}>
        <Search size={22} aria-hidden="true" />
        <span>搜尋</span>
      </button>
      <button
        type="button"
        aria-pressed={!sidebarOpen && active === 'tasks'}
        onClick={onTasks}
      >
        <CircleCheck size={22} aria-hidden="true" />
        <span>待辦</span>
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
    <nav
      className="cms-tabbar fin-tabbar"
      aria-label="帳本"
      onClickCapture={() => haptic()}
    >
      {item('overview', '總覽', LayoutDashboard)}
      {item('transactions', '交易', List)}
      <button type="button" className="cms-tabbar-add" onClick={onAdd}>
        <Plus size={26} aria-hidden="true" />
        <span>記一筆</span>
      </button>
      {item('investments', '投資', TrendingUp)}
      {item('accounts', '帳戶', Wallet)}
    </nav>
  );
}
