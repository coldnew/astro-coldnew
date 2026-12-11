import { FilePlus2, House, PanelLeft, Search } from 'lucide-react';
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
 * iPhone tab bar: the four things reached for most, at the bottom where a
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
      <button type="button" disabled={disabled} onClick={onHome}>
        <House size={22} aria-hidden="true" />
        <span>首頁</span>
      </button>
    </nav>
  );
}
